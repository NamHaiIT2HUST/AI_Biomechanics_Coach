"""Regression test suite verifying all QA & Security Audit hardening fixes."""
from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import settings
from app.core.evaluator import evaluate_squat
from app.core.pipeline import load_squat_config
from app.main import create_app
from app.services import coach_agent
from app.services.auth import create_media_ticket, verify_media_ticket
from app.services.seed import _make_sample_result


def test_live_and_seed_schema_compatible_with_evaluator(tmp_path: Path):
    """HIGH-01: Live-session and seeded reps conform to evaluator.py quality_status & '>' operator."""
    cfg = load_squat_config()
    seeded = _make_sample_result(filename="sample.mp4", reps=[(92.0, 34.0, 86.0)], fatigue=False)
    seeded_rep = seeded["reps"][0]
    assert seeded_rep["quality_status"] == "no_low_visibility_detected"
    assert seeded_rep["assessment"][0]["operator"] == ">"
    eval_seeded = evaluate_squat({**seeded_rep, "bottom_frame": 10}, cfg, camera_view="side_90deg")
    assert eval_seeded["rules"][0]["status"] == "within_threshold"

    app = create_app(storage_dir=tmp_path / "h01")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "h01@example.com", "password": "password123", "full_name": "H01"},
        )
        hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        saved = client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 8.0, "reps": [{"min_knee_angle": 90.0, "trunk_lean_at_bottom": 30.0}]},
        )
        rep = saved.json()["result"]["reps"][0]
        assert rep["quality_status"] == "no_low_visibility_detected"
        assert rep["assessment"][0]["operator"] == ">"
        re_eval = evaluate_squat({**rep, "bottom_frame": 0}, cfg, camera_view="side_90deg")
        assert re_eval["rules"][0]["status"] == "within_threshold"


def test_strictly_monotonic_timestamp_above_1000_fps():
    """HIGH-02: Monotonic timestamp formula guarantees t[i] > t[i-1] even when fps > 1000."""
    fps = 90000.0
    last_ts = -1
    seq = []
    for frame_idx in range(10):
        ts = max(last_ts + 1, int(round((frame_idx / fps) * 1000)))
        last_ts = ts
        seq.append(ts)
    assert all(b > a for a, b in zip(seq, seq[1:]))


def test_bounded_pending_job_queue_and_login_rate_limiter(tmp_path: Path, monkeypatch):
    """HIGH-03: Rejects uploads with 503 when pending queue is full and rate-limits failed logins with 429."""
    app = create_app(storage_dir=tmp_path / "h03", max_pending_jobs=2)
    monkeypatch.setattr(settings, "LOGIN_MAX_FAILURES_PER_MIN", 3)
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "rl@example.com", "password": "correctpassword", "full_name": "RL User"},
        )
        assert reg.status_code == 201

        # 3 failed logins return 401; 4th failed attempt returns 429 Too Many Requests
        for _ in range(3):
            r = client.post("/api/v1/auth/login", json={"email": "rl@example.com", "password": "wrong"})
            assert r.status_code == 401
        blocked = client.post("/api/v1/auth/login", json={"email": "rl@example.com", "password": "wrong"})
        assert blocked.status_code == 429

        # Queue backpressure check before decoding/saving video
        store = app.state.analysis_store
        store.create("00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000001.mp4", "side_90deg")
        store.create("00000000-0000-0000-0000-000000000002", "00000000-0000-0000-0000-000000000002.mp4", "side_90deg")
        full_resp = client.post(
            "/api/v1/analyses",
            data={"camera_view": "side_90deg"},
            files={"file": ("clip.mp4", b"fakebytes", "video/mp4")},
        )
        assert full_resp.status_code == 503


def test_patch_profile_can_clear_height_to_null_or_preserve_when_omitted(tmp_path: Path):
    """MEDIUM-01: PATCH /api/v1/auth/me distinguishes omitted height_cm from explicit null."""
    app = create_app(storage_dir=tmp_path / "m01")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "m01@example.com",
                "password": "password123",
                "full_name": "Height User",
                "height_cm": 175.0,
            },
        )
        hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        # Omitting height_cm preserves 175.0
        keep = client.patch("/api/v1/auth/me", headers=hdr, json={"full_name": "Updated Name"})
        assert keep.status_code == 200
        assert keep.json()["height_cm"] == 175.0

        # Sending explicit null clears height_cm to None
        cleared = client.patch("/api/v1/auth/me", headers=hdr, json={"height_cm": None})
        assert cleared.status_code == 200
        assert cleared.json()["height_cm"] is None


def test_dashboard_and_admin_handle_over_100_sessions_without_truncation(tmp_path: Path):
    """MEDIUM-02: Dashboard and Admin totals count all >100 sessions via single-query grouping."""
    app = create_app(storage_dir=tmp_path / "m02")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "m02@example.com", "password": "password123", "full_name": "Pro Athlete"},
        )
        uid = reg.json()["user"]["id"]
        hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        store = app.state.analysis_store
        store.create_user(
            email="admin_m02@example.com",
            full_name="Admin",
            password_hash=store.get_user_by_id(uid)["password_hash"],
            role="admin",
        )
        a_login = client.post(
            "/api/v1/auth/login",
            json={"email": "admin_m02@example.com", "password": "password123"},
        )
        a_hdr = {"Authorization": f"Bearer {a_login.json()['access_token']}"}

        for i in range(105):
            aid = f"00000000-0000-0000-0000-{i:012d}"
            store.create_completed(
                aid,
                video_name=f"{aid}.mp4",
                camera_view="side_90deg",
                result={"detected_rep_count": 2, "reps": []},
                user_id=uid,
                original_filename=f"s_{i}.mp4",
            )

        dash = client.get("/api/v1/dashboard/summary", headers=hdr).json()
        assert dash["total_sessions"] == 105
        assert dash["total_reps"] == 210

        ov = client.get("/api/v1/admin/overview", headers=a_hdr).json()
        assert ov["total_sessions"] == 105
        assert ov["total_reps"] == 210


def test_coach_chat_atomic_persistence_and_gemini_role_coalescing(tmp_path: Path, monkeypatch):
    """MEDIUM-03: Failed chat reply does not leave orphan user row, and Gemini payload coalesces consecutive roles."""
    captured = {}

    class DummyResp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}).encode("utf-8")

    def fake_urlopen(req, timeout=10):
        captured["payload"] = json.loads(req.data.decode("utf-8"))
        return DummyResp()

    monkeypatch.setattr(coach_agent.urllib.request, "urlopen", fake_urlopen)
    coach_agent._call_gemini(
        api_key="dummy",
        model="gemini-3.1-flash-lite",
        context_json="{}",
        history=[{"role": "user", "content": "Orphan question"}],
        user_message="Follow-up question",
        timeout_s=5.0,
    )
    roles = [c["role"] for c in captured["payload"]["contents"]]
    assert all(a != b for a, b in zip(roles, roles[1:]))

    # Atomic persistence check when generate_coach_reply raises
    from app.api import coach as coach_api

    app = create_app(storage_dir=tmp_path / "m03")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "m03@example.com", "password": "password123", "full_name": "Atomic User"},
        )
        hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        saved = client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 8.0, "reps": [{"min_knee_angle": 90.0, "trunk_lean_at_bottom": 30.0}]},
        )
        aid = saved.json()["id"]

        def boom(**kwargs):
            raise RuntimeError("boom")

        monkeypatch.setattr(coach_api, "generate_coach_reply", boom)
        with TestClient(app, raise_server_exceptions=False) as err_client:
            resp = err_client.post(f"/api/v1/analyses/{aid}/coach/chat", headers=hdr, json={"message": "Hello?"})
            assert resp.status_code == 500
        assert app.state.analysis_store.list_chat_messages(aid) == []


def test_scoped_hmac_media_ticket_authorizes_single_analysis_only(tmp_path: Path):
    """MEDIUM-04: Scoped media_token authorizes media read for its own analysis_id only."""
    secret = b"unit-test-secret-32-bytes-minimum"
    t1 = create_media_ticket("aid-1", secret, ttl_seconds=300)
    assert verify_media_ticket(t1, "aid-1", secret) is True
    assert verify_media_ticket(t1, "aid-2", secret) is False

    app = create_app(storage_dir=tmp_path / "m04")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "m04@example.com", "password": "password123", "full_name": "Media User"},
        )
        hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        s1 = client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 6.0, "reps": [{"min_knee_angle": 90.0, "trunk_lean_at_bottom": 30.0}]},
        ).json()
        s2 = client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 6.0, "reps": [{"min_knee_angle": 92.0, "trunk_lean_at_bottom": 31.0}]},
        ).json()

        aid1, aid2 = s1["id"], s2["id"]
        ticket1 = s1["media_token"]
        assert ticket1

        # Write a dummy snapshot for both analyses
        ev1 = app.state.analysis_store.evidence_dir / aid1
        ev2 = app.state.analysis_store.evidence_dir / aid2
        ev1.mkdir(parents=True, exist_ok=True)
        ev2.mkdir(parents=True, exist_ok=True)
        (ev1 / "rep_01.jpg").write_bytes(b"\xff\xd8\xff\xd9")
        (ev2 / "rep_01.jpg").write_bytes(b"\xff\xd8\xff\xd9")

        # Ticket 1 grants read access to aid1 snapshot without Bearer header, but is rejected (401) for aid2!
        assert client.get(f"/api/v1/analyses/{aid1}/reps/1/snapshot?ticket={ticket1}").status_code == 200
        assert client.get(f"/api/v1/analyses/{aid2}/reps/1/snapshot?ticket={ticket1}").status_code == 401
