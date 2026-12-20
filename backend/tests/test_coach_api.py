"""Tests for AI Biomechanics Coach Agent (summary, chat, providers, ownership)."""
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import create_app
from app.services import coach_agent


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


def _fake_runner(path: Path, *, camera_view: str):
    return {
        'outcome': 'reps_detected',
        'detected_rep_count': 2,
        'reps': [
            {
                'rep_id': 1,
                'bottom_time_s': 1.5,
                'min_knee_angle': 89.0,
                'trunk_lean_at_bottom': 32.0,
                'eccentric_duration_s': 1.2,
                'concentric_duration_s': 1.0,
                'advanced_metrics': {'alignment_pattern': 'balanced', 'smoothness_score': 86.0},
                'assessment': [
                    {'rule_id': 'insufficient_depth', 'status': 'within_threshold', 'measured_value': 89.0, 'benchmark_value': 100.0},
                    {'rule_id': 'excessive_trunk_lean', 'status': 'within_threshold', 'measured_value': 32.0, 'benchmark_value': 45.0},
                ],
            },
            {
                'rep_id': 2,
                'bottom_time_s': 4.1,
                'min_knee_angle': 108.0,
                'trunk_lean_at_bottom': 35.0,
                'eccentric_duration_s': 1.1,
                'concentric_duration_s': 1.2,
                'advanced_metrics': {'alignment_pattern': 'balanced', 'smoothness_score': 81.0},
                'assessment': [
                    {'rule_id': 'insufficient_depth', 'status': 'finding', 'measured_value': 108.0, 'benchmark_value': 100.0},
                    {'rule_id': 'excessive_trunk_lean', 'status': 'within_threshold', 'measured_value': 35.0, 'benchmark_value': 45.0},
                ],
            },
        ],
        'session_summary': {'rep_count': 2, 'available': True, 'mean_knee_depth_deg': 98.5, 'fatigue_indicator': False},
        'video': {'filename': path.name, 'duration_s': 6.0, 'fps': 30.0, 'camera_view': camera_view},
        'coverage': {'status': 'complete', 'missing_frames': 0},
        'pose': {'detection_rate': 1.0},
        'warnings': [],
    }


def test_coach_summary_chat_and_ownership(tmp_path, monkeypatch):
    # Force deterministic offline mode in unit tests (no network dependency)
    monkeypatch.setattr(coach_agent.settings, 'AI_COACH_PROVIDER', 'offline')
    video = make_video(tmp_path / 'coach_demo.mp4')
    app = create_app(storage_dir=tmp_path / 'store', runner=_fake_runner)

    with TestClient(app) as client:
        tok_a = client.post(
            '/api/v1/auth/register',
            json={'email': 'coach_a@example.com', 'password': 'password123', 'full_name': 'Hoc Vien A'},
        ).json()['access_token']
        tok_b = client.post(
            '/api/v1/auth/register',
            json={'email': 'coach_b@example.com', 'password': 'password123', 'full_name': 'Hoc Vien B'},
        ).json()['access_token']
        hdr_a = {'Authorization': f'Bearer {tok_a}'}
        hdr_b = {'Authorization': f'Bearer {tok_b}'}

        with video.open('rb') as handle:
            res = client.post(
                '/api/v1/analyses',
                headers=hdr_a,
                data={'camera_view': 'side_90deg'},
                files={'file': ('coach_demo.mp4', handle, 'video/mp4')},
            )
        assert res.status_code == 202
        aid = res.json()['id']
        wait_for(client, aid, hdr_a)

        # User B cannot access User A's coach endpoints
        assert client.get(f'/api/v1/analyses/{aid}/coach/messages', headers=hdr_b).status_code == 403
        assert client.post(f'/api/v1/analyses/{aid}/coach/summary', headers=hdr_b).status_code == 403
        assert client.post(f'/api/v1/analyses/{aid}/coach/chat', headers=hdr_b, json={'message': 'Hello'}).status_code == 403

        # Generate initial summary (idempotent)
        s1 = client.post(f'/api/v1/analyses/{aid}/coach/summary', headers=hdr_a)
        assert s1.status_code == 200
        body1 = s1.json()
        assert body1['assistant_message']['provider'] == 'offline'
        assert 'Rep 2' in body1['assistant_message']['content']

        s2 = client.post(f'/api/v1/analyses/{aid}/coach/summary', headers=hdr_a)
        assert s2.status_code == 200
        assert s2.json()['assistant_message']['id'] == body1['assistant_message']['id']

        # Chat follow-up persists both user & assistant messages
        c1 = client.post(
            f'/api/v1/analyses/{aid}/coach/chat',
            headers=hdr_a,
            json={'message': 'Rep nào tốt nhất của mình?'},
        )
        assert c1.status_code == 201
        assert 'Rep 1' in c1.json()['assistant_message']['content']

        hist = client.get(f'/api/v1/analyses/{aid}/coach/messages', headers=hdr_a)
        assert hist.status_code == 200
        assert len(hist.json()['messages']) == 3


def test_coach_provider_routing_gemini_and_openai(monkeypatch):
    monkeypatch.setattr(coach_agent.settings, 'GEMINI_API_KEY', 'fake-gemini')
    monkeypatch.setattr(coach_agent.settings, 'GEMINI_API_KEY_FALLBACK', '')
    monkeypatch.setattr(coach_agent.settings, 'OPENAI_API_KEY', 'fake-openai')
    monkeypatch.setattr(coach_agent, '_call_gemini', lambda *args, **kwargs: 'Gemini OK')
    monkeypatch.setattr(coach_agent, '_call_openai', lambda *args, **kwargs: 'OpenAI OK')

    txt_g, prov_g = coach_agent.generate_coach_reply(
        result=_fake_runner(Path('x.mp4'), camera_view='side_90deg'),
        user=None,
        history=[],
        user_message='Test',
        provider_override='gemini',
    )
    assert txt_g == 'Gemini OK'
    assert prov_g.startswith('gemini:')

    txt_o, prov_o = coach_agent.generate_coach_reply(
        result=_fake_runner(Path('x.mp4'), camera_view='side_90deg'),
        user=None,
        history=[],
        user_message='Test',
        provider_override='openai',
    )
    assert txt_o == 'OpenAI OK'
    assert prov_o.startswith('openai:')
