"""Render bottom-frame evidence snapshots for detected squat repetitions.

Produces compact JPEG images showing the active side's skeleton, measured knee
and trunk angles, and quality status warnings at each rep's bottom frame.
"""
from pathlib import Path
import math
from typing import Any

import cv2

from app.core.pose import POSE_CONNECTIONS


def _draw_side_skeleton(image, landmarks: list[dict[str, Any]], side: str, color: tuple[int, int, int]):
    """Draw unilateral skeleton connections for the measured side."""
    h, w = image.shape[:2]
    out = image.copy()
    side_ids = {11, 13, 15, 23, 25, 27, 29, 31} if side == 'left' else {12, 14, 16, 24, 26, 28, 30, 32}
    points: dict[int, tuple[int, int]] = {}
    for lm in landmarks:
        if lm.get('id') in side_ids:
            x, y = float(lm.get('x', math.nan)), float(lm.get('y', math.nan))
            vis = float(lm.get('visibility', 0.0))
            if math.isfinite(x) and math.isfinite(y) and math.isfinite(vis) and vis > 0.3:
                points[int(lm['id'])] = (int(x * w), int(y * h))
    for a, b in POSE_CONNECTIONS:
        if a in points and b in points:
            cv2.line(out, points[a], points[b], color, 3, cv2.LINE_AA)
    for px, py in points.values():
        cv2.circle(out, (px, py), 5, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(out, (px, py), 6, color, 2, cv2.LINE_AA)
    return out


def render_rep_bottom_snapshots(
    video_path: Path,
    pose: dict[str, Any],
    reps: list[dict[str, Any]],
    output_dir: Path,
    *,
    default_side: str,
) -> dict[int, str]:
    """Render one annotated JPEG per detected rep at its bottom_frame.

    Returns a mapping of rep_id -> filename inside output_dir.
    """
    if not reps:
        return {}

    frames = pose.get('frames', [])
    output_dir.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError(f'Cannot open video for evidence rendering: {video_path}')

    created: dict[int, str] = {}
    try:
        for rep in reps:
            rep_id = int(rep['rep_id'])
            bottom_idx = int(rep['bottom_frame'])
            if bottom_idx < 0 or bottom_idx >= len(frames):
                continue

            cap.set(cv2.CAP_PROP_POS_FRAMES, bottom_idx)
            ok, frame = cap.read()
            if not ok:
                continue

            side = rep.get('source_side') or default_side
            is_clean = rep.get('quality_status') == 'no_low_visibility_detected'
            bone_color = (0, 220, 120) if is_clean else (0, 165, 255)
            landmarks = frames[bottom_idx].get('landmarks', [])
            annotated = _draw_side_skeleton(frame, landmarks, side, bone_color)

            # Top banner for readable measurements without obscuring the subject.
            h, w = annotated.shape[:2]
            overlay = annotated.copy()
            banner_h = 68
            cv2.rectangle(overlay, (0, 0), (w, banner_h), (18, 22, 24), -1)
            cv2.addWeighted(overlay, 0.72, annotated, 0.28, 0, annotated)

            knee = rep.get('min_knee_angle')
            trunk = rep.get('trunk_lean_at_bottom')
            knee_txt = f'{knee:.1f}deg' if isinstance(knee, (int, float)) else 'N/A'
            trunk_txt = f'{trunk:.1f}deg' if isinstance(trunk, (int, float)) else 'N/A'
            tag = 'SUPP' if rep.get('supplemented') else 'BASE'
            status_txt = 'OK' if is_clean else 'NEEDS REVIEW'

            line1 = f'Rep {rep_id:02d} ({tag}:{side}) | Frame {bottom_idx} | {status_txt}'
            line2 = f'Knee: {knee_txt} | Trunk: {trunk_txt}'
            cv2.putText(annotated, line1, (12, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.58, (245, 245, 245), 1, cv2.LINE_AA)
            cv2.putText(annotated, line2, (12, 52), cv2.FONT_HERSHEY_SIMPLEX, 0.58, (180, 245, 110), 1, cv2.LINE_AA)

            filename = f'rep_{rep_id:02d}.jpg'
            target = output_dir / filename
            if cv2.imwrite(str(target), annotated, [cv2.IMWRITE_JPEG_QUALITY, 90]):
                created[rep_id] = filename
    finally:
        cap.release()

    return created
