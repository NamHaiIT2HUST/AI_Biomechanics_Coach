"""JSON-grounded AI Biomechanics Coach Agent (Gemini, OpenAI, and Offline fallback)."""
from __future__ import annotations

import json
import logging
import re
import urllib.error
import urllib.request
from typing import Any

from app.config import settings
from app.core.coach_kb import select_kb_entry
from app.services.coach_tools import (
    CoachToolRuntime,
    get_gemini_tools_schema,
    get_openai_tools_schema,
)

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """Bạn là HLV sinh cơ học thể thao (AI Biomechanics Coach) cho đồ án Project III tại SoICT, ĐHBK Hà Nội.
Bạn nhận dữ liệu phân tích Squat ở định dạng JSON từ hệ thống Computer Vision (MediaPipe Pose Heavy + động học).

QUY TẮC BẮT BUỘC:
1. Mọi số liệu (số rep, góc gối, độ ngả thân, thời gian hạ/đẩy, độ mượt, dấu hiệu mỏi) PHẢI trích chính xác từ JSON được cung cấp. Tuyệt đối không tự bịa số liệu hoặc rep không tồn tại.
2. QUY ƯỚC ĐỌC CHỈ SỐ TRONG JSON (rất quan trọng):
   - `status: "within_threshold"` nghĩa là **ĐẠT NGƯỠNG THAM CHIẾU** (tốt); CHỈ `status: "finding"` mới là điểm cần chú ý/sửa.
   - Với **góc gối (`min_knee_angle_deg`)**: góc càng NHỎ tức là squat càng SÂU. Góc `<= 100°` là **đủ sâu (đạt ngưỡng)**; chỉ khi `> 100°` mới là hơi nông (`insufficient_depth`).
   - Với **độ ngả thân (`trunk_lean_deg`)**: góc `<= 45°` là **ổn định (đạt ngưỡng)**; chỉ khi `> 45°` mới là hơi đổ người về trước (`excessive_trunk_lean`).
3. Nếu video có độ phủ một phần (partial coverage), độ rõ thấp hoặc góc quay không phải bên hông (side_90deg), phải nêu rõ giới hạn này trước khi nhận xét.
3. Không chẩn đoán y khoa, không kết luận bệnh lý, không cam kết an toàn tuyệt đối. Luôn dùng ngôn ngữ tham khảo kỹ thuật tập luyện.
4. Viết tiếng Việt tự nhiên, gần gũi, dễ hiểu cho người mới tập gym (tránh thuật ngữ học thuật khó hiểu nếu không giải thích ngắn gọn).
5. Khi tóm tắt buổi tập, luôn tuân thủ cấu trúc 3 phần ngắn gọn:
   - **Điểm làm tốt:** (khen cụ thể điểm đạt ngưỡng)
   - **1 điểm ưu tiên sửa nhất:** (chỉ chọn 1 lỗi nổi bật nhất để người tập không bị ngợp)
   - **Gợi ý buổi tới:** (1 bài tập bổ trợ hoặc 1 lưu ý dễ làm ngay)
6. SỬ DỤNG CÔNG CỤ (AGENT FUNCTION CALLING):
   - Bạn có sẵn 4 công cụ thực thi thật: `get_session_overview`, `inspect_rep_kinematics`, `compare_user_history`, và `search_biomechanics_kb`.
   - Khi người dùng hỏi về tiến bộ / so với các buổi trước: HÃY GỌI `compare_user_history`.
   - Khi người dùng hỏi chi tiết 1 rep cụ thể: HÃY GỌI `inspect_rep_kinematics`.
   - Khi cần bài bổ trợ, cơ chế giải phẫu hoặc nguồn nghiên cứu: HÃY GỌI `search_biomechanics_kb` (TF-IDF RAG) để trích dẫn chính xác.
"""

QUICK_PROMPTS = [
    "Tóm tắt buổi tập này thật dễ hiểu cho người mới",
    "Rep nào của mình tốt nhất và rep nào cần chú ý nhất?",
    "Mình nên tập bài bổ trợ nào trước buổi squat tới?",
]


def build_biomechanics_context(result: dict[str, Any] | None, user: dict[str, Any] | None = None) -> dict[str, Any]:
    """Compress raw analysis result into a compact, grounded JSON context for the LLM."""
    res = result or {}
    video = res.get("video") or {}
    pose = res.get("pose") or {}
    coverage = res.get("coverage") or {}
    summary = res.get("session_summary") or {}
    reps_out = []
    for rep in (res.get("reps") or [])[:25]:
        adv = rep.get("advanced_metrics") or {}
        findings = [
            {
                "rule": r.get("rule_id"),
                "status": r.get("status"),
                "measured": r.get("measured_value"),
                "benchmark": r.get("benchmark_value"),
                "reason": r.get("reason"),
            }
            for r in (rep.get("assessment") or [])
        ]
        reps_out.append(
            {
                "rep_id": rep.get("rep_id"),
                "bottom_time_s": rep.get("bottom_time_s"),
                "min_knee_angle_deg": rep.get("min_knee_angle"),
                "trunk_lean_deg": rep.get("trunk_lean_at_bottom"),
                "eccentric_s": rep.get("eccentric_duration_s"),
                "concentric_s": rep.get("concentric_duration_s"),
                "alignment_pattern": adv.get("alignment_pattern"),
                "smoothness_score": adv.get("smoothness_score"),
                "quality_status": rep.get("quality_status"),
                "findings": findings,
            }
        )
    ctx: dict[str, Any] = {
        "outcome": res.get("outcome"),
        "detected_rep_count": res.get("detected_rep_count", 0),
        "camera_view_selected": video.get("camera_view"),
        "camera_view_estimated": (video.get("estimated_camera_view") or {}).get("estimated_view"),
        "duration_s": video.get("duration_s"),
        "detection_rate": pose.get("detection_rate"),
        "coverage_status": coverage.get("status"),
        "warnings": [w for w in (res.get("warnings") or []) if w],
        "session_summary": summary,
        "reps": reps_out,
    }
    _, kb_drill = select_kb_entry(res)
    ctx["recommended_kb_drill"] = {
        "name": kb_drill["name"],
        "prescription": kb_drill["prescription"],
        "how_to": kb_drill["how_to"],
        "citation": kb_drill["citation"],
    }
    if user:
        ctx["user_profile"] = {
            "full_name": user.get("full_name"),
            "height_cm": user.get("height_cm"),
            "fitness_level": user.get("fitness_level"),
        }
    return ctx


def _offline_reply(
    context: dict[str, Any],
    question: str,
    tool_runtime: CoachToolRuntime | None = None,
) -> str:
    """Deterministic Vietnamese ReAct fallback that still executes real tools (SQLite history + TF-IDF RAG)."""
    if tool_runtime is not None:
        tool_runtime.execute("get_session_overview", {})

    rep_count = int(context.get("detected_rep_count") or 0)
    reps = context.get("reps") or []
    warnings = context.get("warnings") or []
    summary = context.get("session_summary") or {}
    q_low = (question or "").lower()

    if rep_count == 0:
        if tool_runtime is not None:
            tool_runtime.execute("search_biomechanics_kb", {"query": "góc quay camera 2d bên hông 90 độ", "top_k": 2})
        return (
            "**Chưa phát hiện rep Squat nào trong video này.**\n\n"
            "- Hãy kiểm tra lại góc quay (khuyến nghị đặt máy ngang hông 90°, cách 2–3 m và thấy rõ từ đầu tới bàn chân).\n"
            "- Nếu bạn squat khá nhanh, có thể bật chế độ đếm nhanh (0,8 giây) ở màn hình tải video.\n"
            "- *Lưu ý: Đây là hỗ trợ tham khảo kỹ thuật, không phải chẩn đoán y khoa.*"
        )

    depth_findings = [
        r["rep_id"]
        for r in reps
        if any(f.get("rule") == "insufficient_depth" and f.get("status") == "finding" for f in (r.get("findings") or []))
    ]
    trunk_findings = [
        r["rep_id"]
        for r in reps
        if any(f.get("rule") == "excessive_trunk_lean" and f.get("status") == "finding" for f in (r.get("findings") or []))
    ]
    knee_vals = [(r["rep_id"], r["min_knee_angle_deg"]) for r in reps if r.get("min_knee_angle_deg") is not None]
    best_rep = min(knee_vals, key=lambda x: x[1]) if knee_vals else None

    lines = []

    # Check if user mentions a specific rep number (e.g., "Rep 2") or "tốt nhất"
    rep_match = re.search(r"rep\s*#?(\d+)", q_low)
    if tool_runtime is not None and rep_match:
        inspected = tool_runtime.execute("inspect_rep_kinematics", {"rep_id": int(rep_match.group(1))})
        if inspected.get("found"):
            rid = inspected["rep_id"]
            kd = inspected.get("min_knee_angle_deg")
            td = inspected.get("trunk_lean_at_bottom_deg")
            sm = inspected.get("smoothness_score")
            sm_txt = f", độ mượt **{sm:.0f}/100**" if isinstance(sm, (int, float)) else ""
            lines.append(
                f"- **Phân tích chi tiết Rep {rid}:** Góc gối đáy **{kd:.1f}°**, độ ngả thân **{td:.1f}°**{sm_txt}."
            )
    elif "tốt nhất" in q_low and best_rep:
        if tool_runtime is not None:
            tool_runtime.execute("inspect_rep_kinematics", {"rep_id": int(best_rep[0])})
        lines.append(f"Trong {rep_count} rep đo được, **Rep {best_rep[0]}** đạt độ sâu gối tốt nhất (**{best_rep[1]:.1f}°**).")

    # Check if user asks about historical progress
    if tool_runtime is not None and any(kw in q_low for kw in ("tiến bộ", "buổi trước", "lịch sử", "so với", "tuần trước", "cải thiện")):
        hist_cmp = tool_runtime.execute("compare_user_history", {"last_n": 5})
        if hist_cmp.get("available"):
            sd = hist_cmp.get("form_score_delta")
            kd = hist_cmp.get("knee_angle_delta_deg")
            n_prev = hist_cmp.get("previous_sessions_count")
            trend_bits = [f"So với **{n_prev} buổi trước** (Điểm TB cũ: **{hist_cmp.get('previous_avg_form_score')}/100**)"]
            if isinstance(sd, (int, float)):
                trend_bits.append(f"điểm Form hôm nay thay đổi **{sd:+.1f} điểm**")
            if isinstance(kd, (int, float)):
                trend_bits.append(
                    f"độ sâu gối {'sâu hơn' if kd < 0 else 'nông hơn'} **{abs(kd):.1f}°**"
                )
            lines.append("- **Đối chiếu lịch sử tập luyện:** " + ", ".join(trend_bits) + ".")

    # Execute TF-IDF RAG retrieval based on actual fault + user question
    rag_topic = question or ""
    if depth_findings:
        rag_topic += " squat nông độ sâu gối goblet pause box squat"
    elif trunk_findings:
        rag_topic += " đổ thân về trước excessive trunk lean giãn cổ chân bracing"
    elif summary.get("fatigue_indicator"):
        rag_topic += " mỏi cuối set giảm tốc độ concentric velocity nghỉ giữa hiệp"
    else:
        rag_topic += " kỹ thuật tốt ổn định tăng độ khó khởi động warmup"

    rag_citation = None
    if tool_runtime is not None:
        rag_res = tool_runtime.execute("search_biomechanics_kb", {"query": rag_topic, "top_k": 2})
        top_matches = rag_res.get("matches") or []
        if top_matches:
            rag_citation = top_matches[0].get("citation")

    # Good points
    good_parts = [f"Hệ thống ghi nhận **{rep_count} rep** hoàn chỉnh"]
    if not depth_findings and knee_vals:
        avg_k = sum(v for _, v in knee_vals) / len(knee_vals)
        good_parts.append(f"độ sâu gối trung bình đạt **{avg_k:.1f}°** (trong ngưỡng thử nghiệm ≤ 100°)")
    if not trunk_findings:
        good_parts.append("độ ngả thân ở mức ổn định trong ngưỡng tham khảo")
    lines.append(f"- **Điểm làm tốt:** {'; '.join(good_parts)}.")

    # One main priority
    if depth_findings:
        rep_str = ", ".join(f"Rep {i}" for i in depth_findings[:5])
        lines.append(
            f"- **1 điểm ưu tiên sửa nhất:** Độ sâu gối hơi nông ở **{rep_str}** (lớn hơn ngưỡng tham chiếu 100°). "
            "Hãy thử hạ hông chậm và kiểm soát thêm một chút trong biên độ thoải mái."
        )
        drill = "Thử bài **Box Squat** (ngồi chạm ghế thấp ngang gối) hoặc **Goblet Squat giữ đáy 2 giây** để quen cảm giác độ sâu."
    elif trunk_findings:
        rep_str = ", ".join(f"Rep {i}" for i in trunk_findings[:5])
        lines.append(
            f"- **1 điểm ưu tiên sửa nhất:** Thân người hơi đổ về trước ở **{rep_str}** (vượt ngưỡng tham chiếu 45°). "
            "Hãy gồng chặt bụng (bracing) và mở ngực trước khi hạ xuống."
        )
        drill = "Thử bài **Goblet Squat ôm tạ trước ngực** và bài giãn cổ chân (Ankle Dorsiflexion) 5 phút trước buổi tập."
    elif summary.get("fatigue_indicator"):
        lines.append(
            "- **1 điểm ưu tiên sửa nhất:** Các rep cuối có dấu hiệu giảm tốc đẩy lên hoặc tăng độ ngả thân (mỏi cuối set). "
            "Hãy nghỉ giữa các hiệp đủ 90–120 giây để giữ kỹ thuật đều."
        )
        drill = "Tập **Tempo Squat 3-1-1** (hạ 3 giây, dừng 1 giây, đẩy lên 1 giây) với mức tạ nhẹ để tăng độ kiểm soát."
    else:
        lines.append(
            "- **1 điểm ưu tiên sửa nhất:** Chưa ghi nhận sai lệch nổi bật so với ngưỡng thử nghiệm. "
            "Bạn có thể giữ nhịp hạ xuống đều đặn và tiếp tục theo dõi sự ổn định qua các buổi tới."
        )
        drill = "Duy trì khởi động khớp hông – cổ chân 5 phút và giữ nhịp **Tempo 2-1-1**."

    if rag_citation:
        drill = f"{drill} *(Nguồn: {rag_citation})*"
    lines.append(f"- **Gợi ý buổi tới:** {drill}")

    if "camera_view_not_side" in warnings or "partial_coverage" in warnings:
        lines.append(
            "- *Lưu ý dữ liệu:* Một phần khung hình có độ rõ thấp hoặc góc quay chưa phải bên hông chuẩn, bạn nên đối chiếu trực tiếp với video trong Studio."
        )
    lines.append("\n*(Phản hồi tham khảo kỹ thuật từ dữ liệu động học, không phải chẩn đoán y khoa.)*")
    return "\n".join(lines)


def _call_gemini(
    api_key: str,
    model: str,
    context_json: str,
    history: list[dict[str, str]],
    user_message: str,
    timeout_s: float,
    *,
    tool_runtime: CoachToolRuntime | None = None,
    max_steps: int = 3,
) -> str:
    clean_model = model.removeprefix("models/")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{clean_model}:generateContent?key={api_key}"
    contents: list[dict[str, Any]] = [
        {
            "role": "user",
            "parts": [{"text": f"Dữ liệu phân tích Squat (JSON):\n```json\n{context_json}\n```"}],
        },
        {
            "role": "model",
            "parts": [{"text": "Tôi đã đọc dữ liệu JSON sinh cơ học và sẵn sàng sử dụng công cụ để phân tích chính xác."}],
        },
    ]

    def _append_turn(role: str, text_part: str) -> None:
        if contents and contents[-1]["role"] == role:
            contents[-1]["parts"][0]["text"] += f"\n\n{text_part}"
        else:
            contents.append({"role": role, "parts": [{"text": text_part}]})

    for msg in history[-8:]:
        role = "model" if msg["role"] == "assistant" else "user"
        _append_turn(role, msg["content"])
    _append_turn("user", user_message)

    tools_cfg = get_gemini_tools_schema() if tool_runtime is not None else None

    for step in range(max_steps + 1):
        payload: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": contents,
            "generationConfig": {"temperature": 0.35, "maxOutputTokens": 750},
        }
        if tools_cfg is not None and step < max_steps:
            payload["tools"] = tools_cfg

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            body = json.loads(resp.read().decode("utf-8"))

        candidates = body.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini returned no candidates")
        parts = ((candidates[0].get("content") or {}).get("parts")) or []
        fn_calls = [p["functionCall"] for p in parts if isinstance(p, dict) and "functionCall" in p]

        if fn_calls and tool_runtime is not None and step < max_steps:
            contents.append({"role": "model", "parts": parts})
            fn_resp_parts = []
            for fc in fn_calls:
                fn_name = str(fc.get("name") or "")
                fn_args = fc.get("args") if isinstance(fc.get("args"), dict) else {}
                tool_out = tool_runtime.execute(fn_name, fn_args)
                fn_resp_parts.append(
                    {
                        "functionResponse": {
                            "name": fn_name,
                            "response": {"result": tool_out},
                        }
                    }
                )
            contents.append({"role": "function", "parts": fn_resp_parts})
            continue

        text = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
        if not text:
            raise RuntimeError("Gemini returned empty response")
        return text

    raise RuntimeError("Gemini exceeded maximum tool-calling steps")


def _call_openai(
    api_key: str,
    model: str,
    context_json: str,
    history: list[dict[str, str]],
    user_message: str,
    timeout_s: float,
    *,
    tool_runtime: CoachToolRuntime | None = None,
    max_steps: int = 3,
) -> str:
    url = "https://api.openai.com/v1/chat/completions"
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "system", "content": f"Dữ liệu phân tích Squat (JSON):\n```json\n{context_json}\n```"},
    ]
    for msg in history[-8:]:
        role = "assistant" if msg["role"] == "assistant" else "user"
        messages.append({"role": role, "content": msg["content"]})
    messages.append({"role": "user", "content": user_message})

    tools_cfg = get_openai_tools_schema() if tool_runtime is not None else None

    for step in range(max_steps + 1):
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": 0.35,
            "max_tokens": 750,
        }
        if tools_cfg is not None and step < max_steps:
            payload["tools"] = tools_cfg

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        choices = body.get("choices") or []
        if not choices:
            raise RuntimeError("OpenAI returned no choices")
        msg_obj = choices[0].get("message") or {}
        tool_calls = msg_obj.get("tool_calls") or []

        if tool_calls and tool_runtime is not None and step < max_steps:
            messages.append(msg_obj)
            for tc in tool_calls:
                fn = tc.get("function") or {}
                fn_name = str(fn.get("name") or "")
                raw_args = fn.get("arguments") or "{}"
                try:
                    parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
                except ValueError:
                    parsed_args = {}
                tool_out = tool_runtime.execute(fn_name, parsed_args)
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.get("id") or fn_name,
                        "content": json.dumps(tool_out, ensure_ascii=False),
                    }
                )
            continue

        text = (msg_obj.get("content") or "").strip()
        if not text:
            raise RuntimeError("OpenAI returned empty response")
        return text

    raise RuntimeError("OpenAI exceeded maximum tool-calling steps")


def generate_coach_reply(
    *,
    result: dict[str, Any] | None,
    user: dict[str, Any] | None,
    history: list[dict[str, str]],
    user_message: str,
    provider_override: str | None = None,
    store: Any = None,
    current_analysis_id: str | None = None,
    tool_trace_out: list[dict[str, Any]] | None = None,
) -> tuple[str, str]:
    """Return (reply_text, provider_used) with ReAct Tool-Calling and automatic fallback."""
    context = build_biomechanics_context(result, user)
    context_json = json.dumps(context, ensure_ascii=False)
    provider = (provider_override or settings.AI_COACH_PROVIDER or "auto").strip().lower()
    timeout_s = float(settings.AI_COACH_TIMEOUT_S or 25.0)

    def _make_runtime() -> CoachToolRuntime:
        return CoachToolRuntime(
            result=result,
            store=store,
            user=user,
            current_analysis_id=current_analysis_id,
        )

    def _export_trace(rt: CoachToolRuntime) -> None:
        if tool_trace_out is not None:
            tool_trace_out.clear()
            tool_trace_out.extend(rt.trace)

    def try_openai() -> tuple[str, str] | None:
        key = (settings.OPENAI_API_KEY or "").strip()
        if not key:
            return None
        rt = _make_runtime()
        try:
            text = _call_openai(
                key, settings.OPENAI_MODEL, context_json, history, user_message, timeout_s, tool_runtime=rt
            )
            _export_trace(rt)
            return text, f"openai:{settings.OPENAI_MODEL}"
        except Exception as exc:
            logger.warning("OpenAI coach call failed: %s", exc)
            return None

    def try_gemini() -> tuple[str, str] | None:
        keys = [k.strip() for k in (settings.GEMINI_API_KEY, settings.GEMINI_API_KEY_FALLBACK) if (k or "").strip()]
        for idx, key in enumerate(keys):
            rt = _make_runtime()
            try:
                text = _call_gemini(
                    key, settings.GEMINI_MODEL, context_json, history, user_message, timeout_s, tool_runtime=rt
                )
                _export_trace(rt)
                return text, f"gemini:{settings.GEMINI_MODEL}"
            except urllib.error.HTTPError as exc:
                logger.warning("Gemini coach HTTP %s (key #%d)", exc.code, idx + 1)
            except Exception as exc:
                logger.warning("Gemini coach error (key #%d): %s", idx + 1, exc)
        return None

    if provider == "openai":
        out = try_openai()
        if out:
            return out
    elif provider == "gemini":
        out = try_gemini()
        if out:
            return out
    elif provider == "auto":
        # Prefer OpenAI if configured for demo, otherwise Gemini for testing.
        out = try_openai() or try_gemini()
        if out:
            return out

    rt_off = _make_runtime()
    reply = _offline_reply(context, user_message, tool_runtime=rt_off)
    _export_trace(rt_off)
    return reply, "offline"


def build_structured_brief(result: dict[str, Any] | None) -> dict[str, Any]:
    """Build a deterministic, fact-checked Coach Brief backed by Mini-RAG drills and exact Rep timestamps."""
    res = result or {}
    reps = res.get("reps") or []
    coverage = res.get("coverage") or {}
    video = res.get("video") or {}
    warnings = [w for w in (res.get("warnings") or []) if w]

    pattern, drill = select_kb_entry(res)

    def _cite(rep: dict[str, Any]) -> dict[str, Any]:
        rid = int(rep.get("rep_id", 0))
        bt = round(float(rep.get("bottom_time_s") or 0.0), 1)
        return {"rep_id": rid, "bottom_time_s": bt, "label": f"Rep {rid} · {bt:.1f}s"}

    confidence_parts: list[str] = []
    if coverage.get("status") == "partial":
        confidence_parts.append("Một phần khung hình có độ rõ thấp hoặc khớp sát mép khung.")
    if video.get("camera_view") != "side_90deg" or "camera_view_not_side" in warnings:
        confidence_parts.append("Góc quay chưa phải bên hông chuẩn (90°); hãy đối chiếu trực tiếp với video.")
    confidence_note = " ".join(confidence_parts) if confidence_parts else None

    if not reps:
        return {
            "verdict_tone": "caution",
            "headline": "Chưa phát hiện đủ 1 rep Squat hoàn chỉnh",
            "good_points": ["Video đã được giải mã và trích xuất khung xương MediaPipe thành công."],
            "priority_fix": {
                "title": "Kiểm tra góc quay & biên độ chuyển động",
                "detail": "Đặt máy ngang hông (90°), cách 2–3 m thấy trọn từ đầu đến bàn chân, hoặc thử chế độ đếm nhanh 0,8s.",
                "cited_reps": [],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    depth_bad = [
        r
        for r in reps
        if any(a.get("rule_id") == "insufficient_depth" and a.get("status") == "finding" for a in (r.get("assessment") or []))
    ]
    trunk_bad = [
        r
        for r in reps
        if any(a.get("rule_id") == "excessive_trunk_lean" and a.get("status") == "finding" for a in (r.get("assessment") or []))
    ]
    shin_bad = [
        r
        for r in reps
        if any(a.get("rule_id") == "excessive_shin_angle" and a.get("status") == "finding" for a in (r.get("assessment") or []))
    ]
    ecc_bad = [
        r
        for r in reps
        if any(a.get("rule_id") == "uncontrolled_descent" and a.get("status") == "finding" for a in (r.get("assessment") or []))
    ]
    trunk_dom = [
        r for r in reps if (r.get("advanced_metrics") or {}).get("alignment_pattern") == "trunk_dominant"
    ]

    knee_vals = [float(r["min_knee_angle"]) for r in reps if r.get("min_knee_angle") is not None]
    trunk_vals = [float(r["trunk_lean_at_bottom"]) for r in reps if r.get("trunk_lean_at_bottom") is not None]
    avg_knee = round(sum(knee_vals) / len(knee_vals), 1) if knee_vals else None
    avg_trunk = round(sum(trunk_vals) / len(trunk_vals), 1) if trunk_vals else None

    good_points: list[str] = [f"Hoàn thành {len(reps)} rep Squat rõ ràng."]
    if not depth_bad and avg_knee is not None:
        good_points.append(f"Độ sâu gối trung bình đạt {avg_knee:.1f}° (trong ngưỡng tham chiếu ≤ 100°).")
    elif len(reps) - len(depth_bad) > 0:
        good_points.append(f"{len(reps) - len(depth_bad)}/{len(reps)} rep đạt độ sâu gối tốt.")
    if not trunk_bad and avg_trunk is not None:
        good_points.append(f"Độ ngả thân ổn định ở mức {avg_trunk:.1f}° (≤ 45°).")

    if pattern == "insufficient_depth":
        worst = max(depth_bad, key=lambda r: float(r.get("min_knee_angle") or 0.0))
        return {
            "verdict_tone": "caution",
            "headline": f"Cần cải thiện độ sâu gối ở {len(depth_bad)}/{len(reps)} rep",
            "good_points": good_points,
            "priority_fix": {
                "title": "Hạ hông sâu thêm một chút trong biên độ thoải mái",
                "detail": (
                    f"Góc gối tại đáy vượt ngưỡng 100° (cao nhất {float(worst.get('min_knee_angle') or 0):.1f}° ở Rep {worst['rep_id']}). "
                    "Bấm vào chip rep bên dưới để xem ngay khung hình điểm đáy."
                ),
                "cited_reps": [_cite(r) for r in depth_bad[:4]],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    if pattern == "excessive_trunk_lean":
        worst = max(trunk_bad, key=lambda r: float(r.get("trunk_lean_at_bottom") or 0.0))
        return {
            "verdict_tone": "caution",
            "headline": f"Thân người hơi đổ về trước ở {len(trunk_bad)}/{len(reps)} rep",
            "good_points": good_points,
            "priority_fix": {
                "title": "Giữ ngực mở và gồng chặt bụng khi xuống đáy",
                "detail": (
                    f"Độ ngả thân vượt ngưỡng 45° (cao nhất {float(worst.get('trunk_lean_at_bottom') or 0):.1f}° ở Rep {worst['rep_id']}). "
                    "Bấm chip rep bên dưới để đối chiếu tư thế lưng ngay trên video."
                ),
                "cited_reps": [_cite(r) for r in trunk_bad[:4]],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    if pattern == "excessive_shin_angle" and shin_bad:
        worst = max(
            shin_bad,
            key=lambda r: float((r.get("advanced_metrics") or {}).get("shin_angle_at_bottom_deg") or 0.0),
        )
        w_shin = float((worst.get("advanced_metrics") or {}).get("shin_angle_at_bottom_deg") or 0.0)
        return {
            "verdict_tone": "caution",
            "headline": f"Đẩy gối về trước quá mức ở {len(shin_bad)}/{len(reps)} rep",
            "good_points": good_points,
            "priority_fix": {
                "title": "Lùi nhẹ hông ra sau (Hip Hinge) để giảm áp lực trượt khớp gối",
                "detail": (
                    f"Góc nghiêng ống chân vượt ngưỡng 35.5° (lên tới {w_shin:.1f}° ở Rep {worst['rep_id']}), "
                    "khiến trục ống chân lệch nhiều so với thân trên. Bấm chip rep bên dưới để xem điểm đáy."
                ),
                "cited_reps": [_cite(r) for r in shin_bad[:4]],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    if pattern == "uncontrolled_descent" and ecc_bad:
        worst = max(
            ecc_bad,
            key=lambda r: float((r.get("advanced_metrics") or {}).get("peak_eccentric_vel_deg_s") or 0.0),
        )
        w_vel = float((worst.get("advanced_metrics") or {}).get("peak_eccentric_vel_deg_s") or 0.0)
        return {
            "verdict_tone": "caution",
            "headline": f"Tốc độ hạ hông hơi nhanh ở {len(ecc_bad)}/{len(reps)} rep",
            "good_points": good_points,
            "priority_fix": {
                "title": "Hãm tốc độ pha hạ trong 2–3 giây để giữ ổn định đáy",
                "detail": (
                    f"Vận tốc gập gối đỉnh đạt {w_vel:.0f}°/s ở Rep {worst['rep_id']} (> 170°/s). "
                    "Hạ chậm có kiểm soát giúp giảm lực dội lên khớp gối."
                ),
                "cited_reps": [_cite(r) for r in ecc_bad[:4]],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    if pattern == "trunk_dominant_alignment":
        return {
            "verdict_tone": "caution",
            "headline": "Đạt ngưỡng cơ bản, nhưng trục thân hơi thiên về gập hông",
            "good_points": good_points,
            "priority_fix": {
                "title": "Cân bằng góc thân và ống chân song song hơn",
                "detail": "Một số rep có thân gập nhiều hơn góc ống chân. Kiểm tra độ linh hoạt cổ chân và giữ tạ gần trọng tâm.",
                "cited_reps": [_cite(r) for r in trunk_dom[:4]],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    if pattern == "fatigue_late_set":
        last_rep = reps[-1]
        return {
            "verdict_tone": "caution",
            "headline": "Kỹ thuật đạt ngưỡng nhưng có dấu hiệu mỏi ở cuối set",
            "good_points": good_points,
            "priority_fix": {
                "title": "Giữ nhịp đẩy lên ổn định ở các rep cuối",
                "detail": "Tốc độ đẩy lên giảm hoặc thân hơi đổ thêm về cuối hiệp. Nên nghỉ đủ 90–120 giây giữa các set.",
                "cited_reps": [_cite(last_rep)],
            },
            "recommended_drill": drill,
            "confidence_note": confidence_note,
        }

    best = min(reps, key=lambda r: float(r.get("min_knee_angle") or 999.0))
    return {
        "verdict_tone": "positive",
        "headline": f"Buổi tập ổn định — {len(reps)}/{len(reps)} rep đạt ngưỡng tham khảo",
        "good_points": good_points,
        "priority_fix": {
            "title": "Duy trì nhịp kiểm soát & tăng dần độ ổn định",
            "detail": (
                f"Chưa ghi nhận sai lệch nổi bật so với ngưỡng thử nghiệm. "
                f"Rep {best['rep_id']} đạt độ sâu tốt nhất ({float(best.get('min_knee_angle') or 0):.1f}°)."
            ),
            "cited_reps": [_cite(best)],
        },
        "recommended_drill": drill,
        "confidence_note": confidence_note,
    }
