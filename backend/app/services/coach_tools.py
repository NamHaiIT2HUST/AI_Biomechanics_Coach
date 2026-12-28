"""Executable tools and schemas for the ReAct / Function-Calling AI Biomechanics Coach Agent."""
from __future__ import annotations

from typing import Any

from app.core.biomechanics_rag import retrieve_biomechanics_kb
from app.core.scoring import compute_session_form_score

TOOL_SPECS: list[dict[str, Any]] = [
    {
        "name": "get_session_overview",
        "description": (
            "Đọc tổng quan buổi tập Squat hiện tại: số rep phát hiện, điểm Form (0-100), "
            "góc gối trung bình, độ ngả thân trung bình, độ đồng đều CV%, dấu hiệu mỏi cuối set, "
            "góc quay camera và các cảnh báo độ tin cậy."
        ),
        "parameters": {
            "type": "object",
            "properties": {},
            "required": [],
        },
    },
    {
        "name": "inspect_rep_kinematics",
        "description": (
            "Truy xuất chi tiết thông số động học của 1 rep cụ thể theo số thứ tự rep_id "
            "(góc gối đáy, độ ngả thân, góc ống chân, độ lệch thân-ống chân, vận tốc hạ/đẩy, độ mượt và lỗi ngưỡng)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "rep_id": {
                    "type": "integer",
                    "description": "Số thứ tự rep cần kiểm tra (bắt đầu từ 1).",
                }
            },
            "required": ["rep_id"],
        },
    },
    {
        "name": "compare_user_history",
        "description": (
            "Truy vấn cơ sở dữ liệu lịch sử các buổi tập hoàn tất trước đó của học viên để so sánh tiến bộ "
            "(điểm Form, độ sâu gối, độ ngả thân thay đổi như thế nào qua thời gian)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "last_n": {
                    "type": "integer",
                    "description": "Số buổi gần nhất trước buổi này cần lấy để so sánh (từ 1 đến 8, mặc định 5).",
                }
            },
            "required": [],
        },
    },
    {
        "name": "search_biomechanics_kb",
        "description": (
            "Truy xuất kho tri thức sinh cơ học thể thao (TF-IDF RAG từ Schoenfeld 2010, Myer et al. 2014/2015 NSCA) "
            "để tìm nguyên nhân giải phẫu, bài tập bổ trợ chuẩn và trích dẫn khoa học."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Từ khóa tiếng Việt về lỗi kỹ thuật hoặc mục tiêu cần tra cứu (VD: 'đổ thân về trước giãn cổ chân', 'squat nông goblet pause', 'mỏi cuối set').",
                },
                "top_k": {
                    "type": "integer",
                    "description": "Số đoạn tài liệu liên quan nhất cần lấy (1-4, mặc định 3).",
                },
            },
            "required": ["query"],
        },
    },
]


def get_openai_tools_schema() -> list[dict[str, Any]]:
    return [
        {
            "type": "function",
            "function": {
                "name": spec["name"],
                "description": spec["description"],
                "parameters": spec["parameters"],
            },
        }
        for spec in TOOL_SPECS
    ]


def _to_gemini_schema(schema: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {"type": schema["type"].upper()}
    if "description" in schema:
        out["description"] = schema["description"]
    if "properties" in schema:
        out["properties"] = {k: _to_gemini_schema(v) for k, v in schema["properties"].items()}
    if schema.get("required"):
        out["required"] = list(schema["required"])
    return out


def get_gemini_tools_schema() -> list[dict[str, Any]]:
    return [
        {
            "functionDeclarations": [
                {
                    "name": spec["name"],
                    "description": spec["description"],
                    "parameters": _to_gemini_schema(spec["parameters"]),
                }
                for spec in TOOL_SPECS
            ]
        }
    ]


class CoachToolRuntime:
    """Sandboxed read-only tool executor scoped to the active analysis and authenticated user."""

    def __init__(
        self,
        *,
        result: dict[str, Any] | None,
        store: Any = None,
        user: dict[str, Any] | None = None,
        current_analysis_id: str | None = None,
    ):
        self.result = result or {}
        self.store = store
        self.user = user
        self.current_analysis_id = current_analysis_id
        self.trace: list[dict[str, Any]] = []

    def execute(self, name: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        safe_args = dict(args or {})
        if name == "get_session_overview":
            out, summary = self._get_session_overview()
        elif name == "inspect_rep_kinematics":
            out, summary = self._inspect_rep_kinematics(safe_args)
        elif name == "compare_user_history":
            out, summary = self._compare_user_history(safe_args)
        elif name == "search_biomechanics_kb":
            out, summary = self._search_biomechanics_kb(safe_args)
        else:
            out = {"error": f"Unknown tool: {name}"}
            summary = f"Công cụ không hợp lệ: {name}"

        self.trace.append(
            {
                "tool": name,
                "args": safe_args,
                "summary": summary,
            }
        )
        return out

    def _get_session_overview(self) -> tuple[dict[str, Any], str]:
        res = self.result
        reps = res.get("reps") or []
        video = res.get("video") or {}
        pose = res.get("pose") or {}
        coverage = res.get("coverage") or {}
        sess = res.get("session_summary") or {}
        score = compute_session_form_score(res)

        trunks = [float(r["trunk_lean_at_bottom"]) for r in reps if r.get("trunk_lean_at_bottom") is not None]
        mean_trunk = round(sum(trunks) / len(trunks), 1) if trunks else sess.get("mean_trunk_lean_deg")

        depth_fault_reps = [
            r.get("rep_id")
            for r in reps
            if any(a.get("rule_id") == "insufficient_depth" and a.get("status") == "finding" for a in (r.get("assessment") or []))
        ]
        trunk_fault_reps = [
            r.get("rep_id")
            for r in reps
            if any(a.get("rule_id") == "excessive_trunk_lean" and a.get("status") == "finding" for a in (r.get("assessment") or []))
        ]
        out = {
            "outcome": res.get("outcome"),
            "detected_rep_count": int(res.get("detected_rep_count") or len(reps)),
            "form_score": score,
            "mean_knee_depth_deg": sess.get("mean_knee_depth_deg"),
            "mean_trunk_lean_deg": mean_trunk,
            "knee_depth_cv_pct": sess.get("knee_depth_cv_pct"),
            "concentric_vel_drop_pct": sess.get("concentric_vel_drop_pct"),
            "fatigue_indicator": bool(sess.get("fatigue_indicator", False)),
            "depth_fault_rep_ids": depth_fault_reps,
            "trunk_fault_rep_ids": trunk_fault_reps,
            "camera_view_selected": video.get("camera_view"),
            "camera_view_estimated": (video.get("estimated_camera_view") or {}).get("estimated_view"),
            "detection_rate": pose.get("detection_rate"),
            "coverage_status": coverage.get("status"),
            "warnings": [w for w in (res.get("warnings") or []) if w],
        }
        summary = f"Đọc tổng quan buổi tập: {out['detected_rep_count']} rep · Điểm Form {score if score is not None else 'N/A'}/100"
        return out, summary

    def _inspect_rep_kinematics(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        reps = self.result.get("reps") or []
        try:
            target_id = int(args.get("rep_id", 1))
        except (TypeError, ValueError):
            target_id = 1
        match = next((r for r in reps if int(r.get("rep_id", -1)) == target_id), None)
        if match is None:
            avail = [int(r.get("rep_id", 0)) for r in reps]
            return (
                {"found": False, "requested_rep_id": target_id, "available_rep_ids": avail},
                f"Không tìm thấy Rep {target_id} (hiện có: {avail})",
            )
        adv = match.get("advanced_metrics") or {}
        out = {
            "found": True,
            "rep_id": target_id,
            "bottom_time_s": match.get("bottom_time_s"),
            "min_knee_angle_deg": match.get("min_knee_angle"),
            "trunk_lean_at_bottom_deg": match.get("trunk_lean_at_bottom"),
            "eccentric_duration_s": match.get("eccentric_duration_s"),
            "concentric_duration_s": match.get("concentric_duration_s"),
            "pause_duration_s": match.get("pause_duration_s"),
            "quality_status": match.get("quality_status"),
            "shin_angle_at_bottom_deg": adv.get("shin_angle_at_bottom_deg"),
            "trunk_shin_diff_deg": adv.get("trunk_shin_diff_deg"),
            "alignment_pattern": adv.get("alignment_pattern"),
            "peak_eccentric_vel_deg_s": adv.get("peak_eccentric_vel_deg_s"),
            "peak_concentric_vel_deg_s": adv.get("peak_concentric_vel_deg_s"),
            "smoothness_score": adv.get("smoothness_score"),
            "assessment": match.get("assessment") or [],
        }
        k_str = f"{out['min_knee_angle_deg']:.1f}°" if isinstance(out["min_knee_angle_deg"], (int, float)) else "N/A"
        t_str = f"{out['trunk_lean_at_bottom_deg']:.1f}°" if isinstance(out["trunk_lean_at_bottom_deg"], (int, float)) else "N/A"
        return out, f"Soi động học Rep {target_id}: gối {k_str} · ngả thân {t_str}"

    def _compare_user_history(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        if self.store is None or not self.user or not self.user.get("id"):
            return (
                {"available": False, "reason": "no_authenticated_user_history"},
                "Kiểm tra lịch sử: phiên khách hoặc chưa có hồ sơ lưu trữ",
            )
        try:
            last_n = max(1, min(int(args.get("last_n", 5)), 8))
        except (TypeError, ValueError):
            last_n = 5

        rows = self.store.list_by_user(self.user["id"], limit=30)
        prev_completed = [
            r
            for r in rows
            if r.get("status") == "completed"
            and r.get("id") != self.current_analysis_id
            and (r.get("result") or {}).get("reps")
        ][:last_n]

        if not prev_completed:
            return (
                {"available": False, "previous_sessions_count": 0, "note": "Đây là buổi tập có rep đầu tiên của học viên."},
                "Tra cứu lịch sử SQLite: đây là buổi tập đầu tiên có dữ liệu rep",
            )

        prev_items = []
        p_scores, p_knees, p_trunks = [], [], []
        for r in prev_completed:
            res = r.get("result") or {}
            reps = res.get("reps") or []
            sc = compute_session_form_score(res)
            ks = [float(x["min_knee_angle"]) for x in reps if x.get("min_knee_angle") is not None]
            ts = [float(x["trunk_lean_at_bottom"]) for x in reps if x.get("trunk_lean_at_bottom") is not None]
            mk = round(sum(ks) / len(ks), 1) if ks else None
            mt = round(sum(ts) / len(ts), 1) if ts else None
            if sc is not None:
                p_scores.append(sc)
            if mk is not None:
                p_knees.append(mk)
            if mt is not None:
                p_trunks.append(mt)
            prev_items.append(
                {
                    "created_at": (r.get("created_at") or "")[:10],
                    "filename": r.get("original_filename") or "session",
                    "rep_count": len(reps),
                    "form_score": sc,
                    "mean_knee_deg": mk,
                    "mean_trunk_deg": mt,
                }
            )

        cur_score = compute_session_form_score(self.result)
        cur_reps = self.result.get("reps") or []
        ck = [float(x["min_knee_angle"]) for x in cur_reps if x.get("min_knee_angle") is not None]
        ct = [float(x["trunk_lean_at_bottom"]) for x in cur_reps if x.get("trunk_lean_at_bottom") is not None]
        cur_mk = round(sum(ck) / len(ck), 1) if ck else None
        cur_mt = round(sum(ct) / len(ct), 1) if ct else None

        avg_ps = round(sum(p_scores) / len(p_scores), 1) if p_scores else None
        avg_pk = round(sum(p_knees) / len(p_knees), 1) if p_knees else None
        avg_pt = round(sum(p_trunks) / len(p_trunks), 1) if p_trunks else None

        out = {
            "available": True,
            "previous_sessions_count": len(prev_items),
            "current_form_score": cur_score,
            "previous_avg_form_score": avg_ps,
            "form_score_delta": round(cur_score - avg_ps, 1) if (cur_score is not None and avg_ps is not None) else None,
            "current_mean_knee_deg": cur_mk,
            "previous_avg_knee_deg": avg_pk,
            "knee_angle_delta_deg": round(cur_mk - avg_pk, 1) if (cur_mk is not None and avg_pk is not None) else None,
            "note_on_knee_delta": "Giá trị âm nghĩa là Squat sâu hơn các buổi trước; dương nghĩa là nông hơn.",
            "current_mean_trunk_deg": cur_mt,
            "previous_avg_trunk_deg": avg_pt,
            "trunk_lean_delta_deg": round(cur_mt - avg_pt, 1) if (cur_mt is not None and avg_pt is not None) else None,
            "recent_sessions": prev_items,
        }
        return out, f"Đối chiếu {len(prev_items)} buổi tập trước trong SQLite (TB cũ: {avg_ps}/100)"

    def _search_biomechanics_kb(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        query = str(args.get("query") or "squat kỹ thuật bài bổ trợ")
        try:
            top_k = max(1, min(int(args.get("top_k", 3)), 4))
        except (TypeError, ValueError):
            top_k = 3
        hits = retrieve_biomechanics_kb(query, top_k=top_k)
        titles = ", ".join(h["title"][:34] for h in hits[:2])
        return {"query": query, "matches": hits}, f"Truy xuất TF-IDF RAG ({len(hits)} tài liệu: {titles}...)"
