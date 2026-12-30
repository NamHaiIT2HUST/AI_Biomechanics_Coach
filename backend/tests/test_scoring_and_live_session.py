"""Tests for single-source-of-truth Form Score, live webcam session persistence, and password change."""
from fastapi.testclient import TestClient

from app.core.scoring import compute_average_form_score, compute_session_form_score
from app.main import create_app


def test_scoring_single_source_of_truth():
    assert compute_session_form_score(None) is None
    assert compute_session_form_score({'reps': []}) is None

    clean = {
        'reps': [
            {
                'advanced_metrics': {'smoothness_score': 90.0},
                'assessment': [
                    {'rule_id': 'insufficient_depth', 'status': 'within_threshold'},
                    {'rule_id': 'excessive_trunk_lean', 'status': 'within_threshold'},
                ],
            }
        ],
        'session_summary': {'fatigue_indicator': False},
    }
    assert compute_session_form_score(clean) == 98

    fatigued = {
        'reps': [
            {
                'advanced_metrics': {'smoothness_score': 80.0},
                'assessment': [
                    {'rule_id': 'insufficient_depth', 'status': 'finding'},
                    {'rule_id': 'excessive_trunk_lean', 'status': 'within_threshold'},
                ],
            }
        ],
        'session_summary': {'fatigue_indicator': True},
    }
    # 0*45 + 1*35 + 0.8*20 - 6 = 45
    assert compute_session_form_score(fatigued) == 45
    assert compute_average_form_score([98, None, 45]) == 72

    # All-insufficient_data reps (e.g. out-of-frame / low pose quality) must return None, never fake 98/100
    unverified = {
        'reps': [
            {
                'advanced_metrics': {'smoothness_score': 92.0},
                'assessment': [
                    {'rule_id': 'insufficient_depth', 'status': 'insufficient_data'},
                    {'rule_id': 'excessive_trunk_lean', 'status': 'insufficient_data'},
                    {'rule_id': 'excessive_shin_angle', 'status': 'insufficient_data'},
                    {'rule_id': 'uncontrolled_descent', 'status': 'insufficient_data'},
                ],
            }
        ],
        'session_summary': {'fatigue_indicator': False},
    }
    assert compute_session_form_score(unverified) is None


def test_live_session_save_and_change_password(tmp_path):
    app = create_app(storage_dir=tmp_path / 'store')
    with TestClient(app) as client:
        reg = client.post(
            '/api/v1/auth/register',
            json={'email': 'live@example.com', 'password': 'oldpassword', 'full_name': 'Live User'},
        )
        assert reg.status_code == 201
        token = reg.json()['access_token']
        hdr = {'Authorization': f'Bearer {token}'}

        # Empty reps rejected
        empty = client.post('/api/v1/analyses/live-session', headers=hdr, json={'duration_s': 10.0, 'reps': []})
        assert empty.status_code == 422

        # Out-of-range angles & negative duration rejected
        bad_angle = client.post(
            '/api/v1/analyses/live-session',
            headers=hdr,
            json={'duration_s': 10.0, 'reps': [{'min_knee_angle': -5.0, 'trunk_lean_at_bottom': 30.0}]},
        )
        assert bad_angle.status_code == 422
        bad_dur = client.post(
            '/api/v1/analyses/live-session',
            headers=hdr,
            json={'duration_s': -2.0, 'reps': [{'min_knee_angle': 90.0, 'trunk_lean_at_bottom': 30.0}]},
        )
        assert bad_dur.status_code == 422

        # Save valid live session
        saved = client.post(
            '/api/v1/analyses/live-session',
            headers=hdr,
            json={
                'duration_s': 14.5,
                'reps': [
                    {'min_knee_angle': 89.0, 'trunk_lean_at_bottom': 32.0},
                    {'min_knee_angle': 92.5, 'trunk_lean_at_bottom': 35.0},
                ],
            },
        )
        assert saved.status_code == 201
        body = saved.json()
        assert body['status'] == 'completed'
        assert body['has_video'] is False
        assert body['form_score'] == 100

        # Reflected in dashboard summary with matching backend form_score
        dash = client.get('/api/v1/dashboard/summary', headers=hdr)
        assert dash.status_code == 200
        d = dash.json()
        assert d['completed_sessions'] == 1
        assert d['total_reps'] == 2
        assert d['avg_form_score'] == 100
        assert d['recent_trend'][0]['form_score'] == 100

        # Login from a second device before changing password
        second_login = client.post('/api/v1/auth/login', json={'email': 'live@example.com', 'password': 'oldpassword'})
        assert second_login.status_code == 200
        other_hdr = {'Authorization': f"Bearer {second_login.json()['access_token']}"}
        assert client.get('/api/v1/auth/me', headers=other_hdr).status_code == 200

        # Change password checks old password first & rejects identical password
        bad_pw = client.post(
            '/api/v1/auth/change-password',
            headers=hdr,
            json={'current_password': 'wrong', 'new_password': 'newpassword123'},
        )
        assert bad_pw.status_code == 400
        same_pw = client.post(
            '/api/v1/auth/change-password',
            headers=hdr,
            json={'current_password': 'oldpassword', 'new_password': 'oldpassword'},
        )
        assert same_pw.status_code == 400

        ok_pw = client.post(
            '/api/v1/auth/change-password',
            headers=hdr,
            json={'current_password': 'oldpassword', 'new_password': 'newpassword123'},
        )
        assert ok_pw.status_code == 204
        # Current session stays valid, other device session is revoked
        assert client.get('/api/v1/auth/me', headers=hdr).status_code == 200
        assert client.get('/api/v1/auth/me', headers=other_hdr).status_code == 401
        assert client.post('/api/v1/auth/login', json={'email': 'live@example.com', 'password': 'oldpassword'}).status_code == 401
        assert client.post('/api/v1/auth/login', json={'email': 'live@example.com', 'password': 'newpassword123'}).status_code == 200


def test_coach_force_regenerate_preserves_history_on_error(tmp_path, monkeypatch):
    from app.api import coach as coach_api

    app = create_app(storage_dir=tmp_path / 'store_coach')
    with TestClient(app) as client:
        reg = client.post(
            '/api/v1/auth/register',
            json={'email': 'coachsafe@example.com', 'password': 'password123', 'full_name': 'Coach Safe'},
        )
        hdr = {'Authorization': f"Bearer {reg.json()['access_token']}"}
        saved = client.post(
            '/api/v1/analyses/live-session',
            headers=hdr,
            json={'duration_s': 10.0, 'reps': [{'min_knee_angle': 92.0, 'trunk_lean_at_bottom': 34.0}]},
        )
        analysis_id = saved.json()['id']

        first = client.post(f'/api/v1/analyses/{analysis_id}/coach/summary', headers=hdr)
        assert first.status_code == 200
        original_id = first.json()['assistant_message']['id']

        def boom(**kwargs):
            raise RuntimeError('upstream timeout')

        monkeypatch.setattr(coach_api, 'generate_coach_reply', boom)
        with TestClient(app, raise_server_exceptions=False) as err_client:
            failed = err_client.post(f'/api/v1/analyses/{analysis_id}/coach/summary?force=true', headers=hdr)
            assert failed.status_code == 500

        # Existing summary must still be intact!
        msgs = client.get(f'/api/v1/analyses/{analysis_id}/coach/messages', headers=hdr)
        assert msgs.status_code == 200
        body = msgs.json()
        assert len(body['messages']) == 1
        assert body['messages'][0]['id'] == original_id
        # Structured brief & Mini-RAG drill present and fact-checked
        assert body['brief']['verdict_tone'] == 'positive'
        assert body['brief']['recommended_drill']['citation']
        assert body['brief']['priority_fix']['cited_reps'][0]['rep_id'] == 1
        assert len(body['quick_prompts']) == 3


def test_coach_structured_brief_cites_actual_finding_reps(tmp_path):
    app = create_app(storage_dir=tmp_path / 'store_brief')
    with TestClient(app) as client:
        reg = client.post(
            '/api/v1/auth/register',
            json={'email': 'brief@example.com', 'password': 'password123', 'full_name': 'Brief User'},
        )
        hdr = {'Authorization': f"Bearer {reg.json()['access_token']}"}
        saved = client.post(
            '/api/v1/analyses/live-session',
            headers=hdr,
            json={
                'duration_s': 12.0,
                'reps': [
                    {'min_knee_angle': 90.0, 'trunk_lean_at_bottom': 32.0},
                    {'min_knee_angle': 114.0, 'trunk_lean_at_bottom': 36.0},
                ],
            },
        )
        analysis_id = saved.json()['id']
        res = client.get(f'/api/v1/analyses/{analysis_id}/coach/messages', headers=hdr)
        assert res.status_code == 200
        data = res.json()
        assert data['brief']['verdict_tone'] == 'caution'
        assert data['brief']['recommended_drill']['id'] == 'goblet_pause_box_squat'
        assert [c['rep_id'] for c in data['brief']['priority_fix']['cited_reps']] == [2]
        assert 'Rep 2' in data['quick_prompts'][0]


def test_delete_analysis_cascades_chat_messages_and_live_fatigue_stats(tmp_path):
    app = create_app(storage_dir=tmp_path / 'store_cascade')
    with TestClient(app) as client:
        reg = client.post(
            '/api/v1/auth/register',
            json={'email': 'cascade@example.com', 'password': 'password123', 'full_name': 'Cascade User'},
        )
        hdr = {'Authorization': f"Bearer {reg.json()['access_token']}"}
        saved = client.post(
            '/api/v1/analyses/live-session',
            headers=hdr,
            json={
                'duration_s': 18.0,
                'reps': [
                    {'min_knee_angle': 88.0, 'trunk_lean_at_bottom': 30.0},
                    {'min_knee_angle': 90.0, 'trunk_lean_at_bottom': 33.0},
                    {'min_knee_angle': 93.0, 'trunk_lean_at_bottom': 37.0},
                    {'min_knee_angle': 96.0, 'trunk_lean_at_bottom': 41.0},
                ],
            },
        )
        assert saved.status_code == 201
        body = saved.json()
        aid = body['id']
        summary = body['result']['session_summary']
        assert summary['fatigue_indicator'] is True
        assert summary['trunk_drift_first_to_last_deg'] == 11.0
        assert summary['knee_depth_cv_pct'] is not None
        assert summary['trunk_lean_std_deg'] is not None

        # Create a coach message, then delete analysis and ensure no orphan chat rows remain
        assert client.post(f'/api/v1/analyses/{aid}/coach/summary', headers=hdr).status_code == 200
        assert len(app.state.analysis_store.list_chat_messages(aid)) == 1
        assert client.delete(f'/api/v1/analyses/{aid}', headers=hdr).status_code == 204
        assert app.state.analysis_store.list_chat_messages(aid) == []
