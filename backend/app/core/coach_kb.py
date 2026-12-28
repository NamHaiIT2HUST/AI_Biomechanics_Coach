"""Curated sports-biomechanics Mini-RAG knowledge base for Squat coaching.

References:
- Schoenfeld, B. J. (2010). Squatting kinematics and kinetics and their application to
  exercise performance. Journal of Strength and Conditioning Research (NSCA).
- Myer, G. D., Kushner, A. M., Brent, J. L., Schoenfeld, B. J., et al. (2014/2015).
  The Back Squat: A Proposed Assessment of Functional Deficits and Technical Factors
  That Limit Performance (Part 1 & Part 2). Strength and Conditioning Journal (NSCA).
"""
from __future__ import annotations

from typing import Any

DRILL_KB: dict[str, dict[str, str]] = {
    "insufficient_depth": {
        "id": "goblet_pause_box_squat",
        "name": "Goblet Squat dừng đáy 2 giây (hoặc Box Squat)",
        "prescription": "3 hiệp × 8 rep · Nghỉ 90s",
        "how_to": (
            "Ôm tạ nhẹ sát ngực, hạ chậm 3 giây xuống ngang mức đùi song song (hoặc chạm nhẹ ghế thấp), "
            "giữ vững 2 giây ở điểm đáy rồi đẩy lên dứt khoát."
        ),
        "rationale": "Tải đặt trước ngực giúp giữ thân thẳng và tạo phản hồi cảm giác rõ ràng cho độ sâu gối.",
        "citation": "Myer et al. (2014/2015), NSCA Back Squat Assessment",
    },
    "excessive_trunk_lean": {
        "id": "goblet_squat_ankle_mob",
        "name": "Giãn cổ chân (Ankle Dorsiflexion) + Goblet Squat",
        "prescription": "5 phút khởi động + 3 hiệp × 8 rep",
        "how_to": (
            "Đẩy gối chạm tường giữ gót sát sàn (10 lần/bên) trước khi tập; sau đó tập Goblet Squat ôm tạ trước ngực, "
            "hít sâu gồng bụng (bracing) và giữ ngực mở suốt pha hạ xuống."
        ),
        "rationale": "Cải thiện độ gập cổ chân và sức mạnh cơ thân trên giúp giảm xu hướng đổ thân về trước.",
        "citation": "Schoenfeld (2010), JSCR & Myer et al. (2014), NSCA",
    },
    "trunk_dominant_alignment": {
        "id": "heel_elevated_goblet_squat",
        "name": "Squat kê gót nhẹ (1–2 cm) kiểm soát trục thân",
        "prescription": "3 hiệp × 8 rep · Nhịp 3-1-1",
        "how_to": (
            "Đặt miếng kê mỏng 1–2 cm dưới gót chân, đẩy gối tự nhiên theo hướng mũi chân để ống chân và thân người "
            "giữ góc song song hơn tại điểm đáy."
        ),
        "rationale": "Hỗ trợ bù trừ tạm thời khi cổ chân còn cứng, giúp cân bằng mô-men khớp gối và hông.",
        "citation": "Myer et al. (2015), NSCA Targeted Training Techniques",
    },
    "fatigue_late_set": {
        "id": "tempo_squat_pacing",
        "name": "Tempo Squat 3-1-1 & Quản lý thời gian nghỉ",
        "prescription": "3 hiệp × 6–8 rep · Nghỉ 90–120s",
        "how_to": (
            "Hạ người có kiểm soát trong 3 giây, dừng 1 giây tại đáy, đẩy lên nhanh 1 giây; "
            "nghỉ đủ 90–120 giây giữa các hiệp để tránh sụt tốc độ ở các rep cuối."
        ),
        "rationale": "Duy trì tốc độ đẩy lên (concentric velocity) ổn định giúp bảo toàn kỹ thuật cuối set.",
        "citation": "NSCA Essentials of Strength Training & Conditioning",
    },
    "maintenance_solid": {
        "id": "warmup_tempo_progression",
        "name": "Khởi động hông–cổ chân + Duy trì Tempo 2-1-1",
        "prescription": "5 phút khởi động + 3 hiệp × 8 rep",
        "how_to": (
            "Khởi động động khớp hông và cổ chân trước buổi tập; giữ nhịp hạ 2 giây – dừng 1 giây – đẩy lên 1 giây "
            "để duy trì độ đều kỹ thuật khi tăng dần độ khó."
        ),
        "rationale": "Kỹ thuật hiện đạt ngưỡng tham khảo tốt; ưu tiên giữ tính ổn định xuyên suốt cả hiệp.",
        "citation": "Schoenfeld (2010), JSCR",
    },
    "camera_setup_retry": {
        "id": "camera_framing_check",
        "name": "Thiết lập lại góc quay ngang hông 90°",
        "prescription": "Quay thử 3–5 rep chậm · 30 FPS",
        "how_to": (
            "Đặt điện thoại ngang tầm hông cách 2–3 m, đảm bảo thấy rõ từ đỉnh đầu tới bàn chân kể cả khi xuống đáy, "
            "tránh ngược sáng mạnh."
        ),
        "rationale": "Góc quay bên hông rõ toàn thân giúp MediaPipe đo chính xác góc gối và độ ngả thân 2D.",
        "citation": "AI Biomechanics Coach Protocol (Side-View 90°)",
    },
}


def select_kb_entry(result: dict[str, Any] | None) -> tuple[str, dict[str, str]]:
    """Deterministically retrieve the most relevant NSCA-grounded drill from the Mini-RAG KB."""
    res = result or {}
    reps = res.get("reps") or []
    summary = res.get("session_summary") or {}

    if not reps:
        return "camera_setup_retry", DRILL_KB["camera_setup_retry"]

    has_depth = any(
        a.get("rule_id") == "insufficient_depth" and a.get("status") == "finding"
        for r in reps
        for a in (r.get("assessment") or [])
    )
    has_trunk = any(
        a.get("rule_id") == "excessive_trunk_lean" and a.get("status") == "finding"
        for r in reps
        for a in (r.get("assessment") or [])
    )
    has_trunk_dom = any(
        (r.get("advanced_metrics") or {}).get("alignment_pattern") == "trunk_dominant"
        for r in reps
    )

    if has_depth:
        return "insufficient_depth", DRILL_KB["insufficient_depth"]
    if has_trunk:
        return "excessive_trunk_lean", DRILL_KB["excessive_trunk_lean"]
    if has_trunk_dom:
        return "trunk_dominant_alignment", DRILL_KB["trunk_dominant_alignment"]
    if summary.get("fatigue_indicator"):
        return "fatigue_late_set", DRILL_KB["fatigue_late_set"]
    return "maintenance_solid", DRILL_KB["maintenance_solid"]


def build_context_quick_prompts(result: dict[str, Any] | None) -> list[str]:
    """Generate 3 context-aware Vietnamese quick prompts tailored to actual findings."""
    res = result or {}
    reps = res.get("reps") or []
    summary = res.get("session_summary") or {}

    if not reps:
        return [
            "Vì sao video này chưa đếm được rep nào?",
            "Mình cần đặt điện thoại góc nào để AI đo chuẩn nhất?",
            "Khi nào nên bật chế độ đếm nhanh 0,8 giây?",
        ]

    depth_reps = [
        r["rep_id"]
        for r in reps
        if any(a.get("rule_id") == "insufficient_depth" and a.get("status") == "finding" for a in (r.get("assessment") or []))
    ]
    trunk_reps = [
        r["rep_id"]
        for r in reps
        if any(a.get("rule_id") == "excessive_trunk_lean" and a.get("status") == "finding" for a in (r.get("assessment") or []))
    ]

    prompts: list[str] = []
    if depth_reps:
        prompts.append(f"Tại sao Rep {depth_reps[0]} bị hơi nông và cách xuống sâu hơn an toàn?")
    elif trunk_reps:
        prompts.append(f"Tại sao Rep {trunk_reps[0]} bị đổ thân về trước và sửa nhanh ra sao?")
    elif summary.get("fatigue_indicator"):
        prompts.append("Vì sao các rep cuối bị giảm tốc độ và mình nên nghỉ bao lâu?")
    else:
        prompts.append("Kỹ thuật buổi này đã ổn định — mình nên nâng độ khó hay Tempo thế nào?")

    prompts.append("Rep nào của mình tốt nhất và rep nào cần chú ý nhất?")
    prompts.append("So với các buổi trước mình tiến bộ thế nào và nên tập bài bổ trợ nào?")
    return prompts
