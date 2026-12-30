"""Baseline có thể chạy lại trên JSON landmark, kèm cảnh báo độ tin cậy.

Chạy: python -m app.core.landmark_analysis path.json [--min-duration 0.9]
Đây là phân tích thử nghiệm, không phải kết luận về kỹ thuật hay an toàn.
"""
import argparse
from dataclasses import asdict
import json
from pathlib import Path

import numpy as np

from app.core.geometry import calculate_angle_2d, calculate_trunk_lean
from app.core.phases import segment_squat_reps
from app.core.smoothing import smooth_signal_1d


def _smoothing_support(start, end, n):
    """Inclusive input interval influencing outputs start..end (Savgol interp)."""
    if n <= 3:
        return start, end
    win = min(11, n if n % 2 else n - 1)
    half = win // 2
    lo, hi = max(0, start - half), min(n - 1, end + half)
    if start < half:
        lo, hi = 0, max(hi, win - 1)
    if end >= n - half:
        lo, hi = min(lo, n - win), n - 1
    return lo, hi


def analyze_landmarks(data, *, min_duration_s=1.0, min_visibility=0.5, bottom_threshold=150.0,
                      standing_threshold=160.0, prominence=15.0):
    """Phân tích frame liên tục; giữ cảnh báo kể cả khi vẫn tính trên điểm yếu."""
    fps = float(data["fps"])
    width, height = float(data["width"]), float(data["height"])
    if not np.isfinite(fps) or fps <= 0 or not np.isfinite(width) or not np.isfinite(height) or width <= 0 or height <= 0:
        raise ValueError("FPS và kích thước ảnh phải dương và hữu hạn")
    if not 0 <= min_visibility <= 1:
        raise ValueError("min_visibility phải nằm trong [0, 1]")
    frames = data["frames"]
    if not frames:
        raise ValueError("Không có frame landmark")
    if any(frame.get("frame_idx") != i for i, frame in enumerate(frames)):
        raise ValueError("frame_idx phải liên tục từ 0; không được nén frame mất")
    joint_names = ("shoulder", "hip", "knee", "ankle")
    # Ưu tiên bên được lưu trong kết quả; nếu chưa có, chọn bên có visibility trung bình cao hơn.
    side = data.get("dominant_side")
    if side is None:
        scores = {}
        for candidate in ("left", "right"):
            values = []
            for frame in frames:
                by_name = {p.get("name"): p for p in frame.get("landmarks", [])}
                values.extend(float(by_name.get(candidate + "_" + name, {}).get("visibility", 0)) for name in joint_names)
            scores[candidate] = float(np.mean(values))
        side = max(scores, key=scores.get)
    if side not in ("left", "right"):
        raise ValueError("dominant_side phải là left hoặc right")
    knee, hip, trunk = [], [], []
    low_visibility, out_of_frame = [], []
    for i, frame in enumerate(frames):
        points = {p.get("name"): p for p in frame.get("landmarks", [])}
        names = [side + "_" + joint for joint in joint_names]
        if not frame.get("is_detected") or any(name not in points for name in names):
            raise ValueError(f"Frame {i} thiếu pose hoặc khớp; chưa hỗ trợ nội suy có kiểm soát")
        coords, visibility, outside = [], [], False
        for name in names:
            point = points[name]
            x, y, v = float(point["x"]), float(point["y"]), float(point.get("visibility", 0))
            if not np.isfinite([x, y, v]).all() or not 0 <= v <= 1:
                raise ValueError(f"Frame {i} có tọa độ hoặc visibility không hợp lệ")
            coords.append((x * width, y * height))
            visibility.append(v)
            outside |= not (0 <= x <= 1 and 0 <= y <= 1)
        if outside:
            out_of_frame.append(i)
        if min(visibility) < min_visibility:
            low_visibility.append(i)
        knee.append(calculate_angle_2d(*coords[1:]))
        hip.append(calculate_angle_2d(*coords[:3]))
        trunk.append(calculate_trunk_lean(coords[0], coords[1]))
    knee, hip, trunk = (smooth_signal_1d(a) for a in (knee, hip, trunk))
    short_candidates = []
    reps, _ = segment_squat_reps(knee, fps, hip_angles=hip, trunk_lean=trunk, min_duration_s=min_duration_s, bottom_threshold=bottom_threshold,
                               standing_threshold=standing_threshold, prominence=prominence,
                               short_motion_candidates=short_candidates)
    low_set = set(low_visibility)
    outside_set = set(out_of_frame)
    results = []
    for rep in reps:
        rep_span_len = max(1, rep.end_frame - rep.start_frame + 1)
        unreliable_in_rep = sum(
            (i in low_set or i in outside_set)
            for i in range(rep.start_frame, rep.end_frame + 1)
        )
        # Reject hallucinated reps where >=50% of the rep span (or bottom frame + >=35% of span)
        # occurs on low-visibility or out-of-frame extrapolated landmarks (e.g. upper-body-only webcam clips).
        if unreliable_in_rep / rep_span_len >= 0.5 or (
            rep.bottom_frame in outside_set and unreliable_in_rep / rep_span_len >= 0.35
        ):
            continue
        row = asdict(rep)
        row["rep_id"] = len(results) + 1
        row["low_visibility_frames"] = sum(i in low_set for i in range(rep.start_frame, rep.end_frame + 1))
        bottom_lo, bottom_hi = _smoothing_support(rep.bottom_frame, rep.bottom_frame, len(frames))
        row["low_visibility_near_bottom"] = any(i in low_set for i in range(bottom_lo, bottom_hi + 1))
        influence_start, influence_end = _smoothing_support(rep.start_frame, rep.end_frame, len(frames))
        row["low_visibility_in_filter_window"] = sum(i in low_set for i in range(influence_start, influence_end + 1))
        row["out_of_frame_in_filter_window"] = sum(i in outside_set for i in range(influence_start, influence_end + 1))
        row["quality_status"] = "needs_review" if row["low_visibility_in_filter_window"] or row["out_of_frame_in_filter_window"] else "no_low_visibility_detected"
        results.append(row)
    return {
        "video_name": data.get("video_name"), "fps": fps, "dominant_side": side,
        "frames": len(frames), "min_visibility": min_visibility,
        "low_visibility_frames": len(low_visibility), "out_of_frame_frames": len(out_of_frame), "min_duration_s": min_duration_s, "bottom_threshold": bottom_threshold,
        "warning": "Landmark dưới ngưỡng vẫn được dùng; kết quả chỉ để khảo sát, chưa được kiểm chứng." if low_visibility else "Kết quả chưa được kiểm chứng bằng nhãn độc lập.",
        "reps": results, "short_motion_candidates": short_candidates,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--min-duration", type=float, default=1.0)
    parser.add_argument("--min-visibility", type=float, default=0.5)
    parser.add_argument("--bottom-threshold", type=float, default=150.0)
    parser.add_argument("--allow-partial", action="store_true", help="Analyze contiguous detected spans; report missing-frame gaps")
    args = parser.parse_args()
    data = json.loads(args.path.read_text(encoding="utf-8"))
    if args.allow_partial:
        from app.core.partial_landmark_analysis import analyze_detected_spans
        result = analyze_detected_spans(data, min_duration_s=args.min_duration, min_visibility=args.min_visibility, bottom_threshold=args.bottom_threshold)
    else:
        result = analyze_landmarks(data, min_duration_s=args.min_duration, min_visibility=args.min_visibility, bottom_threshold=args.bottom_threshold)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
