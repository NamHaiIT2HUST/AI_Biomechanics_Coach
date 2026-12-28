"""Unit and integration tests for TF-IDF Biomechanics RAG and ReAct Function-Calling Coach Agent."""
from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.biomechanics_rag import BIOMECHANICS_CORPUS, retrieve_biomechanics_kb
from app.main import create_app
from app.services import coach_agent
from app.services.coach_tools import CoachToolRuntime, get_gemini_tools_schema, get_openai_tools_schema


def test_tfidf_biomechanics_rag_retrieval_relevance():
    """TF-IDF Cosine retriever ranks matching biomechanical concepts at top-1 with citations."""
    assert len(BIOMECHANICS_CORPUS) >= 16

    ankle_hits = retrieve_biomechanics_kb("cổ chân cứng nhón gót đổ người ankle dorsiflexion", top_k=3)
    assert len(ankle_hits) == 3
    assert ankle_hits[0]["id"] == "kb_04_ankle_dorsiflexion"
    assert ankle_hits[0]["relevance_score"] > 0.1
    assert "Myer" in ankle_hits[0]["citation"]

    depth_hits = retrieve_biomechanics_kb("squat nông chưa đủ độ sâu goblet pause dừng đáy", top_k=2)
    assert depth_hits[0]["topic"] == "squat_depth"

    fatigue_hits = retrieve_biomechanics_kb("mỏi cuối set giảm tốc độ concentric velocity nghỉ giữa hiệp", top_k=2)
    assert fatigue_hits[0]["id"] == "kb_10_fatigue_velocity_loss"


def test_coach_tool_runtime_executes_all_four_tools_and_records_trace(tmp_path: Path):
    """CoachToolRuntime executes overview, rep inspection, SQLite history comparison, and TF-IDF RAG."""
    app = create_app(storage_dir=tmp_path / "tools_store")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "agent@example.com", "password": "password123", "full_name": "Agent Tester"},
        ).json()
        hdr = {"Authorization": f"Bearer {reg['access_token']}"}
        user = app.state.analysis_store.get_user_by_id(reg["user"]["id"])

        # Session 1 (shallower squat: 112 deg)
        client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 9.0, "reps": [{"min_knee_angle": 112.0, "trunk_lean_at_bottom": 42.0}]},
        )
        # Session 2 (improved squat: 90 deg & 94 deg)
        s2 = client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={
                "duration_s": 12.0,
                "reps": [
                    {"min_knee_angle": 90.0, "trunk_lean_at_bottom": 32.0},
                    {"min_knee_angle": 94.0, "trunk_lean_at_bottom": 34.0},
                ],
            },
        ).json()

        rt = CoachToolRuntime(
            result=s2["result"],
            store=app.state.analysis_store,
            user=user,
            current_analysis_id=s2["id"],
        )
        ov = rt.execute("get_session_overview", {})
        assert ov["detected_rep_count"] == 2
        assert ov["form_score"] == 100

        rep1 = rt.execute("inspect_rep_kinematics", {"rep_id": 1})
        assert rep1["found"] is True
        assert rep1["min_knee_angle_deg"] == 90.0

        hist = rt.execute("compare_user_history", {"last_n": 5})
        assert hist["available"] is True
        assert hist["previous_sessions_count"] == 1
        assert hist["knee_angle_delta_deg"] < 0  # Deeper than session 1!
        assert hist["form_score_delta"] > 0

        kb = rt.execute("search_biomechanics_kb", {"query": "tăng độ khó kỹ thuật tốt", "top_k": 2})
        assert len(kb["matches"]) == 2
        assert len(rt.trace) == 4


def test_gemini_and_openai_multiturn_function_calling_loops(monkeypatch):
    """Verifies multi-step functionCall -> functionResponse (Gemini) and tool_calls -> tool (OpenAI)."""
    assert get_gemini_tools_schema()[0]["functionDeclarations"][0]["name"] == "get_session_overview"
    assert get_openai_tools_schema()[0]["function"]["name"] == "get_session_overview"

    sample_res = {
        "outcome": "reps_detected",
        "detected_rep_count": 1,
        "reps": [
            {
                "rep_id": 1,
                "min_knee_angle": 109.0,
                "trunk_lean_at_bottom": 34.0,
                "assessment": [{"rule_id": "insufficient_depth", "status": "finding"}],
            }
        ],
        "session_summary": {"mean_knee_depth_deg": 109.0, "fatigue_indicator": False},
    }

    # 1) Gemini 2-turn mock: Turn 1 requests inspect_rep_kinematics + search_biomechanics_kb -> Turn 2 answers
    gemini_calls = []

    class FakeHttpResp:
        def __init__(self, body_dict: dict):
            self._raw = json.dumps(body_dict).encode("utf-8")

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return self._raw

    def fake_gemini_urlopen(req, timeout=10):
        payload = json.loads(req.data.decode("utf-8"))
        gemini_calls.append(payload)
        if len(gemini_calls) == 1:
            return FakeHttpResp(
                {
                    "candidates": [
                        {
                            "content": {
                                "role": "model",
                                "parts": [
                                    {"functionCall": {"name": "inspect_rep_kinematics", "args": {"rep_id": 1}}},
                                    {
                                        "functionCall": {
                                            "name": "search_biomechanics_kb",
                                            "args": {"query": "squat nông goblet pause", "top_k": 2},
                                        }
                                    },
                                ],
                            }
                        }
                    ]
                }
            )
        # Verify Turn 2 received role="function" with matching functionResponse blocks!
        last_turn = payload["contents"][-1]
        assert last_turn["role"] == "function"
        assert len(last_turn["parts"]) == 2
        assert last_turn["parts"][0]["functionResponse"]["name"] == "inspect_rep_kinematics"
        return FakeHttpResp(
            {"candidates": [{"content": {"role": "model", "parts": [{"text": "Rep 1 góc gối 109° cần tập Goblet Pause Squat."}]}}]}
        )

    monkeypatch.setattr(coach_agent.urllib.request, "urlopen", fake_gemini_urlopen)
    monkeypatch.setattr(coach_agent.settings, "GEMINI_API_KEY", "test-gem-key")
    trace_g: list[dict] = []
    txt_g, prov_g = coach_agent.generate_coach_reply(
        result=sample_res,
        user=None,
        history=[],
        user_message="Phân tích Rep 1 giúp mình",
        provider_override="gemini",
        tool_trace_out=trace_g,
    )
    assert "109°" in txt_g
    assert prov_g.startswith("gemini:")
    assert [t["tool"] for t in trace_g] == ["inspect_rep_kinematics", "search_biomechanics_kb"]

    # 2) OpenAI 2-turn mock: Turn 1 returns tool_calls -> Turn 2 receives role="tool" and answers
    openai_calls = []

    def fake_openai_urlopen(req, timeout=10):
        payload = json.loads(req.data.decode("utf-8"))
        openai_calls.append(payload)
        if len(openai_calls) == 1:
            return FakeHttpResp(
                {
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": None,
                                "tool_calls": [
                                    {
                                        "id": "call_1",
                                        "type": "function",
                                        "function": {"name": "get_session_overview", "arguments": "{}"},
                                    }
                                ],
                            }
                        }
                    ]
                }
            )
        tool_msg = payload["messages"][-1]
        assert tool_msg["role"] == "tool"
        assert tool_msg["tool_call_id"] == "call_1"
        return FakeHttpResp(
            {"choices": [{"message": {"role": "assistant", "content": "Tổng quan: 1 rep góc 109°."}}]}
        )

    monkeypatch.setattr(coach_agent.urllib.request, "urlopen", fake_openai_urlopen)
    monkeypatch.setattr(coach_agent.settings, "OPENAI_API_KEY", "test-oai-key")
    trace_o: list[dict] = []
    txt_o, prov_o = coach_agent.generate_coach_reply(
        result=sample_res,
        user=None,
        history=[],
        user_message="Tổng quan buổi này?",
        provider_override="openai",
        tool_trace_out=trace_o,
    )
    assert "109°" in txt_o
    assert prov_o.startswith("openai:")
    assert [t["tool"] for t in trace_o] == ["get_session_overview"]


def test_coach_api_persists_and_returns_tool_trace(tmp_path: Path, monkeypatch):
    """End-to-end API check: POST /coach/chat executes tools, persists tool_trace in SQLite, and returns it on GET."""
    monkeypatch.setattr(coach_agent.settings, "AI_COACH_PROVIDER", "offline")
    app = create_app(storage_dir=tmp_path / "api_trace")
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": "trace@example.com", "password": "password123", "full_name": "Trace User"},
        ).json()
        hdr = {"Authorization": f"Bearer {reg['access_token']}"}
        client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 8.0, "reps": [{"min_knee_angle": 106.0, "trunk_lean_at_bottom": 38.0}]},
        )
        s2 = client.post(
            "/api/v1/analyses/live-session",
            headers=hdr,
            json={"duration_s": 8.0, "reps": [{"min_knee_angle": 92.0, "trunk_lean_at_bottom": 33.0}]},
        ).json()
        aid = s2["id"]

        chat = client.post(
            f"/api/v1/analyses/{aid}/coach/chat",
            headers=hdr,
            json={"message": "So với buổi trước hôm nay Rep 1 của mình có tiến bộ không?"},
        )
        assert chat.status_code == 201
        trace = chat.json()["assistant_message"]["tool_trace"]
        called_tools = [t["tool"] for t in trace]
        assert "compare_user_history" in called_tools
        assert "inspect_rep_kinematics" in called_tools
        assert "search_biomechanics_kb" in called_tools

        # Reloading GET /messages preserves tool_trace from SQLite
        reloaded = client.get(f"/api/v1/analyses/{aid}/coach/messages", headers=hdr).json()
        assistant_msgs = [m for m in reloaded["messages"] if m["role"] == "assistant"]
        assert len(assistant_msgs[0]["tool_trace"]) >= 3
