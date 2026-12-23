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

        # Change password checks old password first
        bad_pw = client.post(
            '/api/v1/auth/change-password',
            headers=hdr,
            json={'current_password': 'wrong', 'new_password': 'newpassword123'},
        )
        assert bad_pw.status_code == 400

        ok_pw = client.post(
            '/api/v1/auth/change-password',
            headers=hdr,
            json={'current_password': 'oldpassword', 'new_password': 'newpassword123'},
        )
        assert ok_pw.status_code == 204
        assert client.post('/api/v1/auth/login', json={'email': 'live@example.com', 'password': 'oldpassword'}).status_code == 401
        assert client.post('/api/v1/auth/login', json={'email': 'live@example.com', 'password': 'newpassword123'}).status_code == 200
