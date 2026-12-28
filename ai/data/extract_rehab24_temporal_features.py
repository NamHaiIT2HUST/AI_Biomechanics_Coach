"""Extract 23 Static + Temporal Trajectory kinematic features per rep from REHAB24-6 pose caches.

Strictly restricted to development splits ('train' and 'validation') for multi-model
LOSO-CV comparison, ablation study, and permutation feature importance. Never touches
the held-out 'test' split and never overwrites existing files unless --overwrite is set.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "ai" / "data"))

from app.config import settings
from app.core.biomechanics_insights import calculate_shin_inclination
from app.core.geometry import calculate_angle_2d, calculate_trunk_lean
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config
from app.core.smoothing import smooth_signal_1d
from benchmark_rehab24_rep_count import sha256
from extract_rehab24_rep_features import _match_reps_to_references
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / "rehab24_6"

STATIC_FEATURES: tuple[str, ...] = (
    "min_knee_angle",
    "knee_rom",
    "min_hip_angle",
    "hip_rom",
    "trunk_lean_at_bottom",
    "max_trunk_lean",
    "eccentric_duration_s",
    "concentric_duration_s",
    "pause_duration_s",
    "total_duration_s",
    "eccentric_ratio",
)

TEMPORAL_FEATURES: tuple[str, ...] = (
    "shin_angle_at_bottom",
    "trunk_shin_diff",
    "peak_eccentric_vel",
    "peak_concentric_vel",
    "concentric_eccentric_vel_ratio",
    "smoothness_score",
    "knee_phase_25",
    "knee_phase_50",
    "knee_phase_75",
    "trunk_phase_25",
    "trunk_phase_50",
    "trunk_phase_75",
)

ALL_MODEL_FEATURES: tuple[str, ...] = STATIC_FEATURES + TEMPORAL_FEATURES


def compute_side_kinematic_signals(pose: dict, side: str) -> dict[str, np.ndarray]:
    """Compute smoothed knee, hip, trunk, shin angles and min visibility across frames."""
    width = float(pose["width"])
    height = float(pose["height"])
    joints = ("shoulder", "hip", "knee", "ankle")
    knee_raw, hip_raw, trunk_raw, shin_raw, min_vis = [], [], [], [], []
    for frame in pose["frames"]:
        points = {p.get("name"): p for p in frame.get("landmarks", []) if isinstance(p, dict)}
        coords = []
        vis_vals = []
        for j in joints:
            pt = points.get(f"{side}_{j}")
            coords.append((float(pt["x"]) * width, float(pt["y"]) * height))
            vis_vals.append(float(pt.get("visibility", 0.0)))
        knee_raw.append(calculate_angle_2d(*coords[1:]))
        hip_raw.append(calculate_angle_2d(*coords[:3]))
        trunk_raw.append(calculate_trunk_lean(coords[0], coords[1]))
        shin_raw.append(calculate_shin_inclination(coords[2], coords[3]))
        min_vis.append(min(vis_vals))
    return {
        "knee": smooth_signal_1d(knee_raw),
        "hip": smooth_signal_1d(hip_raw),
        "trunk": smooth_signal_1d(trunk_raw),
        "shin": smooth_signal_1d(shin_raw),
        "min_vis": np.asarray(min_vis, dtype=float),
    }


def _phase_interp(seg: np.ndarray, phases: tuple[float, ...] = (0.25, 0.50, 0.75)) -> list[float]:
    if len(seg) == 0:
        return [float("nan")] * len(phases)
    if len(seg) == 1:
        return [float(seg[0])] * len(phases)
    src_grid = np.linspace(0.0, 1.0, len(seg))
    vals = np.interp(np.asarray(phases, dtype=float), src_grid, seg)
    return [float(v) for v in vals]


def build_temporal_rep_features(rep: dict, signals: dict[str, np.ndarray], fps: float) -> dict[str, float | None]:
    """Extract all 23 Static + Temporal Trajectory features (+ quality metadata field) for one rep."""
    lo, hi = int(rep["start_frame"]), int(rep["end_frame"])
    bottom = min(max(int(rep["bottom_frame"]), lo), hi)

    knee_seg = np.asarray(signals["knee"][lo : hi + 1], dtype=float)
    hip_seg = np.asarray(signals["hip"][lo : hi + 1], dtype=float)
    trunk_seg = np.asarray(signals["trunk"][lo : hi + 1], dtype=float)
    shin_seg = np.asarray(signals["shin"][lo : hi + 1], dtype=float)
    vis_seg = np.asarray(signals["min_vis"][lo : hi + 1], dtype=float)

    total_dur = float(rep["total_duration_s"])
    ecc_dur = float(rep["eccentric_duration_s"])
    con_dur = float(rep["concentric_duration_s"])
    pause_dur = float(rep["pause_duration_s"])

    trunk_bottom = float(rep["trunk_lean_at_bottom"]) if rep.get("trunk_lean_at_bottom") is not None else float(signals["trunk"][bottom])
    shin_bottom = float(signals["shin"][bottom]) if len(shin_seg) else None
    trunk_shin_diff = (trunk_bottom - shin_bottom) if (trunk_bottom is not None and shin_bottom is not None) else None

    peak_ecc_vel = None
    peak_con_vel = None
    vel_ratio = None
    smoothness = None
    if len(knee_seg) >= 4 and fps > 0:
        dt = 1.0 / float(fps)
        vel = np.gradient(knee_seg, dt)
        rel_b = max(1, min(len(vel) - 2, bottom - lo))
        ecc_v = vel[: rel_b + 1]
        con_v = vel[rel_b:]
        peak_ecc_vel = float(abs(np.min(ecc_v))) if len(ecc_v) else 0.0
        peak_con_vel = float(max(0.0, np.max(con_v))) if len(con_v) else 0.0
        vel_ratio = float(peak_con_vel / max(peak_ecc_vel, 1.0))
        acc = np.gradient(vel, dt)
        acc_rms = float(np.sqrt(np.mean(acc ** 2))) if len(acc) else 0.0
        smoothness = float(100.0 * math.exp(-acc_rms / 1200.0))

    kp25, kp50, kp75 = _phase_interp(knee_seg)
    tp25, tp50, tp75 = _phase_interp(trunk_seg)

    features: dict[str, float | None] = {
        # Static 11
        "min_knee_angle": float(rep["min_knee_angle"]),
        "knee_rom": float(np.max(knee_seg) - np.min(knee_seg)) if len(knee_seg) else None,
        "min_hip_angle": float(np.min(hip_seg)) if len(hip_seg) else None,
        "hip_rom": float(np.max(hip_seg) - np.min(hip_seg)) if len(hip_seg) else None,
        "trunk_lean_at_bottom": trunk_bottom,
        "max_trunk_lean": float(np.max(trunk_seg)) if len(trunk_seg) else None,
        "eccentric_duration_s": ecc_dur,
        "concentric_duration_s": con_dur,
        "pause_duration_s": pause_dur,
        "total_duration_s": total_dur,
        "eccentric_ratio": float(ecc_dur / total_dur) if total_dur > 0 else None,
        # Temporal & Kinematic Dynamics 12
        "shin_angle_at_bottom": shin_bottom,
        "trunk_shin_diff": trunk_shin_diff,
        "peak_eccentric_vel": peak_ecc_vel,
        "peak_concentric_vel": peak_con_vel,
        "concentric_eccentric_vel_ratio": vel_ratio,
        "smoothness_score": smoothness,
        "knee_phase_25": kp25,
        "knee_phase_50": kp50,
        "knee_phase_75": kp75,
        "trunk_phase_25": tp25,
        "trunk_phase_50": tp50,
        "trunk_phase_75": tp75,
        # Diagnostic quality metadata (excluded from ML matrix X)
        "min_visibility_in_rep": float(np.min(vis_seg)) if len(vis_seg) else None,
    }
    for k, v in features.items():
        if v is not None and not np.isfinite(v):
            raise ValueError(f"Non-finite feature {k}: {v}")
    return features


def extract_temporal_camera_features(
    *,
    camera: str,
    pose_dir: Path,
    output_path: Path,
    data_dir: Path = DATA,
    output_root: Path = OUTPUT,
    model_path: Path | None = None,
    overwrite: bool = False,
) -> dict:
    """Extract 23 Static+Temporal features for train & validation splits of one camera."""
    splits = ("train", "validation")
    if output_path.exists() and not overwrite:
        raise FileExistsError(f"Refusing to overwrite {output_path} (pass --overwrite if intentional)")

    video_rows = [json.loads(line) for line in (data_dir / "videos_manifest.jsonl").read_text(encoding="utf8").splitlines()]
    quality_path = data_dir / "quality_review_manifest.jsonl"
    ref_path = quality_path if quality_path.exists() else (data_dir / "paired_reps_manifest.jsonl")
    ref_rows = [json.loads(line) for line in ref_path.read_text(encoding="utf8").splitlines()]

    subjects = defaultdict(set)
    for row in video_rows:
        subjects[row["subject_id"]].add(row["split"])
    if any(len(s) != 1 for s in subjects.values()):
        raise ValueError("Subject split leakage detected in manifest")

    selected_videos = sorted(
        (r for r in video_rows if r["camera"] == camera and r["split"] in splits),
        key=lambda r: (r["split"], r["video_id"]),
    )
    if not selected_videos:
        raise ValueError(f"No development videos found for camera={camera}")

    params = _parameters(load_squat_config())
    model_hash = sha256(model_path if model_path is not None else settings.MODEL_PATH)

    records = []
    coverage_by_split: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    label_counts_by_split: dict[str, Counter] = defaultdict(Counter)

    for video in selected_videos:
        video_id, split = video["video_id"], video["split"]
        cache_path = pose_dir / f"{video_id}_c{camera}.json"
        if not cache_path.exists():
            raise FileNotFoundError(f"Missing pose cache: {cache_path}")
        cache = json.loads(cache_path.read_text(encoding="utf8"))
        provenance, pose = cache["provenance"], cache["pose"]
        expected = {
            "dataset": "REHAB24-6",
            "video_id": video_id,
            "camera": camera,
            "split": split,
            "video_sha256": sha256(output_root / video["path"]),
            "model_sha256": model_hash,
        }
        if any(provenance.get(k) != v for k, v in expected.items()):
            raise ValueError(f"Pose provenance mismatch: {video_id} camera {camera}")
        if pose["total_frames"] != len(pose["frames"]) or pose["total_frames"] != video["frame_count"]:
            raise ValueError(f"Pose frame count mismatch: {video_id} camera {camera}")

        fps = float(pose["fps"])
        analysis = analyze_detected_spans(pose, **params, bilateral_supplement=True)
        refs = [r for r in ref_rows if r["video_id"] == video_id and r["camera"] == camera and r["split"] == split]
        matched_pairs, unmatched_refs, unmatched_preds = _match_reps_to_references(analysis["reps"], refs)

        coverage_by_split[split]["reference_reps"] += len(refs)
        coverage_by_split[split]["detected_reps"] += len(analysis["reps"])
        coverage_by_split[split]["matched_reps"] += len(matched_pairs)
        coverage_by_split[split]["unmatched_reference"] += unmatched_refs
        coverage_by_split[split]["unmatched_predictions"] += unmatched_preds

        if analysis["status"] != "complete":
            coverage_by_split[split]["partial_videos"] += 1
            continue

        side_signals = {side: compute_side_kinematic_signals(pose, side) for side in ("left", "right")}
        for rep, ref in matched_pairs:
            src_side = rep.get("source_side", analysis["dominant_side"])
            features = build_temporal_rep_features(rep, side_signals[src_side], fps=fps)
            label = int(ref["correctness_source"])
            label_counts_by_split[split][str(label)] += 1
            records.append(
                {
                    "sample_id": f"{video_id}_c{camera}_rep_{ref['rep_id']:02d}",
                    "video_id": video_id,
                    "subject_id": str(video["subject_id"]),
                    "camera": camera,
                    "split": split,
                    "label": label,
                    "source_rep_id": int(ref["rep_id"]),
                    "source_side": src_side,
                    "supplemented": bool(rep.get("supplemented", False)),
                    "quality_status": rep.get("quality_status"),
                    "features": features,
                }
            )

    payload = {
        "dataset": "REHAB24-6",
        "camera": camera,
        "splits": list(splits),
        "static_features": list(STATIC_FEATURES),
        "temporal_features": list(TEMPORAL_FEATURES),
        "all_model_features": list(ALL_MODEL_FEATURES),
        "pose_model_sha256": model_hash,
        "coverage_by_split": {sp: dict(stats) for sp, stats in sorted(coverage_by_split.items())},
        "label_counts_by_split": {sp: dict(cnt) for sp, cnt in sorted(label_counts_by_split.items())},
        "total_samples": len(records),
        "samples": records,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    mode = "w" if overwrite else "x"
    with output_path.open(mode, encoding="utf8") as out:
        json.dump(payload, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write("\n")

    return {
        "camera": camera,
        "splits": list(splits),
        "n_static_features": len(STATIC_FEATURES),
        "n_temporal_features": len(TEMPORAL_FEATURES),
        "n_total_features": len(ALL_MODEL_FEATURES),
        "total_samples": len(records),
        "label_counts_by_split": payload["label_counts_by_split"],
        "output_path": str(output_path),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--camera", required=True, choices=("17", "18"))
    parser.add_argument("--pose-dir", type=Path, default=ROOT / "data/outputs/rehab24_pose")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()

    summary = extract_temporal_camera_features(
        camera=args.camera,
        pose_dir=args.pose_dir,
        output_path=args.output,
        overwrite=args.overwrite,
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
