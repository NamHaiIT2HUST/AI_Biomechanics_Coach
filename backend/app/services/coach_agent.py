"""JSON-grounded AI Biomechanics Coach Agent (Gemini, OpenAI, and Offline fallback)."""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from typing import Any

from app.config import settings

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
    if user:
        ctx["user_profile"] = {
            "full_name": user.get("full_name"),
            "height_cm": user.get("height_cm"),
            "fitness_level": user.get("fitness_level"),
        }
    return ctx


def _offline_reply(context: dict[str, Any], question: str) -> str:
    """Deterministic Vietnamese coach fallback strictly grounded in JSON metrics."""
    rep_count = int(context.get("detected_rep_count") or 0)
    reps = context.get("reps") or []
    warnings = context.get("warnings") or []
    summary = context.get("session_summary") or {}

    if rep_count == 0:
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
    q_low = (question or "").lower()
    if "tốt nhất" in q_low and best_rep:
        lines.append(f"Trong {rep_count} rep đo được, **Rep {best_rep[0]}** đạt độ sâu gối tốt nhất (**{best_rep[1]:.1f}°**).")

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
            "parts": [{"text": "Tôi đã đọc dữ liệu JSON sinh cơ học và sẵn sàng phân tích chính xác theo số đo."}],
        },
    ]
    for msg in history[-8:]:
        role = "model" if msg["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": msg["content"]}]})
    contents.append({"role": "user", "parts": [{"text": user_message}]})

    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 700},
    }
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
    text = "".join(p.get("text", "") for p in parts).strip()
    if not text:
        raise RuntimeError("Gemini returned empty response")
    return text


def _call_openai(
    api_key: str,
    model: str,
    context_json: str,
    history: list[dict[str, str]],
    user_message: str,
    timeout_s: float,
) -> str:
    url = "https://api.openai.com/v1/chat/completions"
    messages: list[dict[str, str]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "system", "content": f"Dữ liệu phân tích Squat (JSON):\n```json\n{context_json}\n```"},
    ]
    for msg in history[-8:]:
        role = "assistant" if msg["role"] == "assistant" else "user"
        messages.append({"role": role, "content": msg["content"]})
    messages.append({"role": "user", "content": user_message})

    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.35,
        "max_tokens": 700,
    }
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
    text = ((choices[0].get("message") or {}).get("content") or "").strip()
    if not text:
        raise RuntimeError("OpenAI returned empty response")
    return text


def generate_coach_reply(
    *,
    result: dict[str, Any] | None,
    user: dict[str, Any] | None,
    history: list[dict[str, str]],
    user_message: str,
    provider_override: str | None = None,
) -> tuple[str, str]:
    """Return (reply_text, provider_used) with automatic fallback to offline engine."""
    context = build_biomechanics_context(result, user)
    context_json = json.dumps(context, ensure_ascii=False)
    provider = (provider_override or settings.AI_COACH_PROVIDER or "auto").strip().lower()
    timeout_s = float(settings.AI_COACH_TIMEOUT_S or 25.0)

    def try_openai() -> tuple[str, str] | None:
        key = (settings.OPENAI_API_KEY or "").strip()
        if not key:
            return None
        try:
            text = _call_openai(key, settings.OPENAI_MODEL, context_json, history, user_message, timeout_s)
            return text, f"openai:{settings.OPENAI_MODEL}"
        except Exception as exc:
            logger.warning("OpenAI coach call failed: %s", exc)
            return None

    def try_gemini() -> tuple[str, str] | None:
        keys = [k.strip() for k in (settings.GEMINI_API_KEY, settings.GEMINI_API_KEY_FALLBACK) if (k or "").strip()]
        for idx, key in enumerate(keys):
            try:
                text = _call_gemini(key, settings.GEMINI_MODEL, context_json, history, user_message, timeout_s)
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

    return _offline_reply(context, user_message), "offline"
