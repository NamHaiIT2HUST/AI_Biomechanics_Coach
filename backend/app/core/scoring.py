"""Single Source of Truth for experimental Squat Form Score (0-100)."""
from __future__ import annotations

from typing import Any, Iterable


def _rule_pass_ratio(reps: list[dict[str, Any]], rule_id: str) -> float | None:
    evaluated = 0
    passed = 0
    for rep in reps:
        statuses = [
            rule.get("status")
            for rule in (rep.get("assessment") or [])
            if rule.get("rule_id") == rule_id
        ]
        if any(s in ("within_threshold", "finding") for s in statuses):
            evaluated += 1
            if not any(s == "finding" for s in statuses):
                passed += 1
    if evaluated == 0:
        return None
    return passed / evaluated


def compute_session_form_score(result: dict[str, Any] | None) -> int | None:
    """Compute experimental 0-100 Squat Form Score for a single completed analysis.

    Returns None when no reps were detected or when all detected reps lack sufficient
    pose quality / supported camera view for threshold evaluation (all insufficient_data).
    - When 4-criterion kinematic assessment is present (video pipeline):
        Depth (30%) + Trunk stability (25%) + Shin/knee tracking (25%) + Descent control & smoothness (20%)
    - When only 2-angle assessment is present (Live Mirror or legacy 2-rule sessions):
        Depth (45%/55%) + Trunk stability (35%/45%) + Smoothness (20% if available)
    - End-of-set fatigue adjustment: -6 points when fatigue_indicator is true.
    """
    if not result:
        return None
    reps = result.get("reps") or []
    if not reps:
        return None

    depth_pass = _rule_pass_ratio(reps, "insufficient_depth")
    trunk_pass = _rule_pass_ratio(reps, "excessive_trunk_lean")
    if depth_pass is None or trunk_pass is None:
        return None

    has_kinematic_rules = any(
        rule.get("rule_id") in ("excessive_shin_angle", "uncontrolled_descent")
        and rule.get("status") in ("within_threshold", "finding")
        for rep in reps
        for rule in (rep.get("assessment") or [])
    )

    smooth_vals = [
        float((rep.get("advanced_metrics") or {}).get("smoothness_score"))
        for rep in reps
        if isinstance((rep.get("advanced_metrics") or {}).get("smoothness_score"), (int, float))
    ]
    smooth_ratio = (sum(smooth_vals) / len(smooth_vals) / 100.0) if smooth_vals else None

    if has_kinematic_rules:
        shin_pass = _rule_pass_ratio(reps, "excessive_shin_angle")
        descent_pass = _rule_pass_ratio(reps, "uncontrolled_descent")
        shin_val = shin_pass if shin_pass is not None else 0.5 * (depth_pass + trunk_pass)
        descent_val = descent_pass if descent_pass is not None else 0.5 * (depth_pass + trunk_pass)
        control_ratio = (0.55 * descent_val + 0.45 * smooth_ratio) if smooth_ratio is not None else descent_val
        raw = depth_pass * 30.0 + trunk_pass * 25.0 + shin_val * 25.0 + control_ratio * 20.0
    else:
        raw = (
            depth_pass * 45.0 + trunk_pass * 35.0 + smooth_ratio * 20.0
            if smooth_ratio is not None
            else depth_pass * 55.0 + trunk_pass * 45.0
        )

    if (result.get("session_summary") or {}).get("fatigue_indicator"):
        raw -= 6.0
    return max(0, min(100, int(round(raw))))


def compute_average_form_score(scores: Iterable[int | None]) -> int | None:
    valid = [int(s) for s in scores if s is not None]
    if not valid:
        return None
    return max(0, min(100, int(round(sum(valid) / len(valid)))))
