"""Single Source of Truth for experimental Squat Form Score (0-100)."""
from __future__ import annotations

from typing import Any, Iterable


def compute_session_form_score(result: dict[str, Any] | None) -> int | None:
    """Compute experimental 0-100 Squat Form Score for a single completed analysis.

    Returns None when no reps were detected.
    Weights:
      - Depth pass ratio (min_knee_angle <= 100°): 45% (or 55% if smoothness unavailable)
      - Trunk stability pass ratio (trunk_lean <= 45°): 35% (or 45% if smoothness unavailable)
      - Mean smoothness score (0..100): 20%
      - Fatigue adjustment: -6 points when end-of-set fatigue_indicator is true
    """
    if not result:
        return None
    reps = result.get("reps") or []
    if not reps:
        return None

    depth_pass = (
        sum(
            1
            for rep in reps
            if not any(
                rule.get("rule_id") == "insufficient_depth" and rule.get("status") == "finding"
                for rule in (rep.get("assessment") or [])
            )
        )
        / len(reps)
    )
    trunk_pass = (
        sum(
            1
            for rep in reps
            if not any(
                rule.get("rule_id") == "excessive_trunk_lean" and rule.get("status") == "finding"
                for rule in (rep.get("assessment") or [])
            )
        )
        / len(reps)
    )
    smooth_vals = [
        float((rep.get("advanced_metrics") or {}).get("smoothness_score"))
        for rep in reps
        if isinstance((rep.get("advanced_metrics") or {}).get("smoothness_score"), (int, float))
    ]
    smooth_ratio = (sum(smooth_vals) / len(smooth_vals) / 100.0) if smooth_vals else None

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
