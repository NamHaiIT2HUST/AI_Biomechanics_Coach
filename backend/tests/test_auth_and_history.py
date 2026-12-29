"""Tests for authentication, user profile, per-user history, ownership, and dashboard summary."""
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import create_app


def make_video(path: Path) -> Path:
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*'mp4v'), 10.0, (64, 64))
    assert writer.isOpened()
    frame = np.zeros((64, 64, 3), dtype=np.uint8)
    for _ in range(3):
        writer.write(frame)
    writer.release()
    return path


def wait_for(client: TestClient, analysis_id: str, headers: dict):
    for _ in range(100):
        res = client.get(f'/api/v1/analyses/{analysis_id}', headers=headers)
        assert res.status_code == 200
        body = res.json()
        if body['status'] in ('completed', 'failed'):
            return body
        time.sleep(0.02)
    raise AssertionError('Analysis did not finish in time')


def _fake_runner(knee_angle: float, trunk_lean: float, reps: int = 3, fatigue: bool = False):
    def runner(path: Path, *, camera_view: str):
        return {
            'outcome': 'reps_detected',
            'detected_rep_count': reps,
            'reps': [
                {
                    'rep_id': i + 1,
                    'min_knee_angle': knee_angle + i,
                    'trunk_lean_at_bottom': trunk_lean,
                    'advanced_metrics': {'smoothness_score': 82.0},
                    'assessment': [
                        {'rule_id': 'insufficient_depth', 'status': 'within_threshold'},
                        {'rule_id': 'excessive_trunk_lean', 'status': 'finding' if trunk_lean > 45 else 'within_threshold'},
                    ],
                }
                for i in range(reps)
            ],
            'session_summary': {
                'rep_count': reps,
                'available': True,
                'mean_knee_depth_deg': knee_angle + 1.0,
                'knee_depth_cv_pct': 3.2,
                'fatigue_indicator': fatigue,
            },
            'video': {'filename': path.name, 'duration_s': 6.5, 'fps': 30.0, 'camera_view': camera_view},
            'coverage': {'status': 'complete', 'missing_frames': 0},
            'pose': {'detection_rate': 1.0},
            'warnings': [],
        }

    return runner


def test_register_login_profile_and_logout(tmp_path):
    app = create_app(storage_dir=tmp_path / 'store', runner=_fake_runner(88.0, 32.0))
    with TestClient(app) as client:
        # Weak password rejected
        bad = client.post(
            '/api/v1/auth/register',
            json={'email': 'alice@example.com', 'password': '123', 'full_name': 'Alice'},
        )
        assert bad.status_code == 422

        # Register succeeds
        reg = client.post(
            '/api/v1/auth/register',
            json={
                'email': 'Alice@Example.com',
                'password': 'password123',
                'full_name': 'Nguyen Alice',
                'height_cm': 168.0,
                'fitness_level': 'intermediate',
            },
        )
        assert reg.status_code == 201
        data = reg.json()
        token = data['access_token']
        assert data['user']['email'] == 'alice@example.com'
        assert data['user']['full_name'] == 'Nguyen Alice'
        assert data['user']['height_cm'] == 168.0

        # Duplicate email rejected
        dup = client.post(
            '/api/v1/auth/register',
            json={'email': 'alice@example.com', 'password': 'password123', 'full_name': 'Alice 2'},
        )
        assert dup.status_code == 409

        # Wrong password rejected
        wrong = client.post('/api/v1/auth/login', json={'email': 'alice@example.com', 'password': 'wrong'})
        assert wrong.status_code == 401

        # /me works with bearer token and updates profile
        headers = {'Authorization': f'Bearer {token}'}
        me = client.get('/api/v1/auth/me', headers=headers)
        assert me.status_code == 200
        assert me.json()['fitness_level'] == 'intermediate'

        updated = client.patch(
            '/api/v1/auth/me',
            headers=headers,
            json={'full_name': 'Alice Pro', 'height_cm': 170.5, 'fitness_level': 'advanced'},
        )
        assert updated.status_code == 200
        assert updated.json()['full_name'] == 'Alice Pro'
        assert updated.json()['height_cm'] == 170.5
        assert updated.json()['fitness_level'] == 'advanced'

        # Logout revokes token
        out = client.post('/api/v1/auth/logout', headers=headers)
        assert out.status_code == 204
        assert client.get('/api/v1/auth/me', headers=headers).status_code == 401

        # Login again succeeds
        relogin = client.post('/api/v1/auth/login', json={'email': 'alice@example.com', 'password': 'password123'})
        assert relogin.status_code == 200
        assert relogin.json()['user']['full_name'] == 'Alice Pro'


def test_user_history_dashboard_and_ownership_isolation(tmp_path):
    video = make_video(tmp_path / 'squat_demo.mp4')
    app = create_app(storage_dir=tmp_path / 'store', runner=_fake_runner(86.0, 34.0, reps=4, fatigue=True))

    with TestClient(app) as client:
        # Unauthenticated history/dashboard blocked
        assert client.get('/api/v1/analyses').status_code == 401
        assert client.get('/api/v1/dashboard/summary').status_code == 401

        token_a = client.post(
            '/api/v1/auth/register',
            json={'email': 'a@example.com', 'password': 'password123', 'full_name': 'User A'},
        ).json()['access_token']
        token_b = client.post(
            '/api/v1/auth/register',
            json={'email': 'b@example.com', 'password': 'password123', 'full_name': 'User B'},
        ).json()['access_token']

        headers_a = {'Authorization': f'Bearer {token_a}'}
        headers_b = {'Authorization': f'Bearer {token_b}'}

        # User A uploads two analyses
        created_ids = []
        for idx in range(2):
            with video.open('rb') as handle:
                res = client.post(
                    '/api/v1/analyses',
                    headers=headers_a,
                    data={'camera_view': 'side_90deg'},
                    files={'file': (f'session_{idx + 1}.mp4', handle, 'video/mp4')},
                )
            assert res.status_code == 202
            job_id = res.json()['id']
            wait_for(client, job_id, headers_a)
            created_ids.append(job_id)

        # User A sees 2 items in history
        hist_a = client.get('/api/v1/analyses', headers=headers_a)
        assert hist_a.status_code == 200
        assert hist_a.json()['total'] == 2
        assert hist_a.json()['items'][0]['original_filename'] == 'session_2.mp4'
        assert hist_a.json()['items'][0]['detected_rep_count'] == 4

        # Dashboard summary aggregates correctly
        summary_a = client.get('/api/v1/dashboard/summary', headers=headers_a)
        assert summary_a.status_code == 200
        s = summary_a.json()
        assert s['total_sessions'] == 2
        assert s['completed_sessions'] == 2
        assert s['total_reps'] == 8
        assert s['avg_knee_depth_deg'] == 87.0
        assert s['avg_trunk_lean_deg'] == 34.0
        assert s['avg_smoothness_score'] == 82.0
        assert s['fatigue_sessions'] == 2
        assert len(s['recent_trend']) == 2

        # User B sees 0 items and cannot access or delete User A's analysis
        assert client.get('/api/v1/analyses', headers=headers_b).json()['total'] == 0
        target_id = created_ids[0]
        assert client.get(f'/api/v1/analyses/{target_id}').status_code == 401
        assert client.get(f'/api/v1/analyses/{target_id}', headers=headers_b).status_code == 403
        assert client.get(f'/api/v1/analyses/{target_id}/video', headers=headers_b).status_code == 403
        assert client.delete(f'/api/v1/analyses/{target_id}', headers=headers_b).status_code == 403

        # User A can stream video via query token (used by HTML <video src="...?token=...">)
        vid_res = client.get(f'/api/v1/analyses/{target_id}/video?token={token_a}')
        assert vid_res.status_code == 200

        # User A can delete their own analysis
        assert client.delete(f'/api/v1/analyses/{target_id}', headers=headers_a).status_code == 204
        assert client.get('/api/v1/analyses', headers=headers_a).json()['total'] == 1



def test_profile_setup_weight_goals_and_source_type(tmp_path):
    app = create_app(storage_dir=tmp_path / 'store', runner=_fake_runner(89.0, 33.0))
    with TestClient(app) as client:
        reg = client.post(
            '/api/v1/auth/register',
            json={
                'email': 'newbie@example.com',
                'password': 'password123',
                'full_name': 'New Lifter',
            },
        )
        assert reg.status_code == 201
        user = reg.json()['user']
        token = reg.json()['access_token']
        headers = {'Authorization': f'Bearer {token}'}
        assert user['profile_completed'] is False
        assert user['weight_kg'] is None
        assert user['training_goal'] == 'technique'

        # Complete profile with height, weight, goal, and injury notes
        patched = client.patch(
            '/api/v1/auth/me',
            headers=headers,
            json={
                'height_cm': 174.5,
                'weight_kg': 70.2,
                'fitness_level': 'intermediate',
                'training_goal': 'mobility',
                'injury_notes': 'Cổ chân hơi cứng',
                'profile_completed': True,
            },
        )
        assert patched.status_code == 200
        u2 = patched.json()
        assert u2['height_cm'] == 174.5
        assert u2['weight_kg'] == 70.2
        assert u2['training_goal'] == 'mobility'
        assert u2['injury_notes'] == 'Cổ chân hơi cứng'
        assert u2['profile_completed'] is True

        # Save a live webcam session and verify source_type='live' & exercise_id='squat'
        live_res = client.post(
            '/api/v1/analyses/live-session',
            headers=headers,
            json={
                'duration_s': 15.0,
                'reps': [
                    {'min_knee_angle': 92.0, 'trunk_lean_at_bottom': 34.0},
                    {'min_knee_angle': 94.0, 'trunk_lean_at_bottom': 36.0},
                ],
            },
        )
        assert live_res.status_code == 201
        hist = client.get('/api/v1/analyses', headers=headers).json()
        assert hist['total'] == 1
        assert hist['items'][0]['source_type'] == 'live'
        assert hist['items'][0]['exercise_id'] == 'squat'
