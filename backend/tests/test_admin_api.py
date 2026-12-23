"""Tests for Admin role access control and PII-anonymized user monitoring."""
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.seed import seed_demo_data


def test_admin_overview_and_user_detail_hides_pii(tmp_path):
    app = create_app(storage_dir=tmp_path / 'store')
    with TestClient(app) as client:
        seed_demo_data(app.state.analysis_store)

        # Regular user gets 403 on admin endpoints
        user_login = client.post(
            '/api/v1/auth/login',
            json={'email': 'user@biomechanics.local', 'password': 'User123!'},
        )
        assert user_login.status_code == 200
        assert user_login.json()['user']['role'] == 'user'
        user_hdr = {'Authorization': f"Bearer {user_login.json()['access_token']}"}
        assert client.get('/api/v1/admin/overview', headers=user_hdr).status_code == 403

        # Admin gets 200 and anonymized user list (zero PII)
        admin_login = client.post(
            '/api/v1/auth/login',
            json={'email': 'admin@biomechanics.local', 'password': 'Admin123!'},
        )
        assert admin_login.status_code == 200
        assert admin_login.json()['user']['role'] == 'admin'
        admin_hdr = {'Authorization': f"Bearer {admin_login.json()['access_token']}"}

        overview = client.get('/api/v1/admin/overview', headers=admin_hdr)
        assert overview.status_code == 200
        body = overview.json()
        assert body['total_users'] == 2
        assert body['completed_sessions'] == 5
        raw_text = overview.text
        # Strictly verify PII (real names, raw emails, filenames) NEVER leak in admin responses
        assert 'Nguyễn Minh Anh' not in raw_text
        assert 'Trần Hoàng Nam' not in raw_text
        assert 'user@biomechanics.local' not in raw_text
        assert 'athlete2@biomechanics.local' not in raw_text

        target_id = body['users'][0]['user_id']
        detail = client.get(f'/api/v1/admin/users/{target_id}/detail', headers=admin_hdr)
        assert detail.status_code == 200
        d = detail.json()
        assert d['user_code'].startswith('HV-')
        assert len(d['recent_sessions']) >= 2
        detail_text = detail.text
        assert 'Nguyễn Minh Anh' not in detail_text
        assert 'squat_tuan1_buoi1.mp4' not in detail_text
        assert 'squat_heavy_set1.mp4' not in detail_text
        assert isinstance(d['avg_form_score'], int)

        # Status & search filters work cleanly
        attn = client.get('/api/v1/admin/overview?status=needs_attention', headers=admin_hdr)
        assert attn.status_code == 200
        assert all(u['progress_status'] == 'needs_attention' for u in attn.json()['users'])

        # Admin config returns active thresholds and never leaks API keys
        cfg = client.get('/api/v1/admin/config', headers=admin_hdr)
        assert cfg.status_code == 200
        cfg_json = cfg.json()
        assert cfg_json['exercise_id'] == 'squat'
        assert len(cfg_json['rules']) >= 2
        assert 'GEMINI_API_KEY' not in cfg.text
        assert 'OPENAI_API_KEY' not in cfg.text
        assert 'AQ.Ab8RN6' not in cfg.text
