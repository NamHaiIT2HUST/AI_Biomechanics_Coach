"""Extract per-rep kinematic features from verified REHAB24-6 pose caches.

Separates metadata/labels from prediction-time features, separates camera 17 and
camera 18, never imputes missing values with zero, and blocks test extraction
unless --confirm-final-test is explicitly provided.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))

from app.config import settings
from app.core.geometry import calculate_angle_2d, calculate_trunk_lean
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config
from app.core.smoothing import smooth_signal_1d
from benchmark_rehab24_rep_count import sha256
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / 'rehab24_6'
FEATURE_NAMES = (
    'min_knee_angle',
    'knee_rom',
    'min_hip_angle',
    'hip_rom',
    'trunk_lean_at_bottom',
    'max_trunk_lean',
    'eccentric_duration_s',
    'concentric_duration_s',
    'pause_duration_s',
    'total_duration_s',
    'eccentric_ratio',
    'min_visibility_in_rep',
)


def _compute_side_signals(pose: dict, side: str) -> dict[str, np.ndarray]:
    """Compute smoothed knee, hip, trunk angles and per-frame min visibility for one side."""
    width = float(pose['width'])
    height = float(pose['height'])
    joints = ('shoulder', 'hip', 'knee', 'ankle')
    knee_raw, hip_raw, trunk_raw, min_vis = [], [], [], []
    for frame in pose['frames']:
        points = {p.get('name'): p for p in frame.get('landmarks', []) if isinstance(p, dict)}
        coords = []
        vis_vals = []
        for j in joints:
            pt = points.get(f'{side}_{j}')
            coords.append((float(pt['x']) * width, float(pt['y']) * height))
            vis_vals.append(float(pt.get('visibility', 0.0)))
        knee_raw.append(calculate_angle_2d(*coords[1:]))
        hip_raw.append(calculate_angle_2d(*coords[:3]))
        trunk_raw.append(calculate_trunk_lean(coords[0], coords[1]))
        min_vis.append(min(vis_vals))
    return {
        'knee': smooth_signal_1d(knee_raw),
        'hip': smooth_signal_1d(hip_raw),
        'trunk': smooth_signal_1d(trunk_raw),
        'min_vis': np.asarray(min_vis, dtype=float),
    }


def _match_reps_to_references(reps: list[dict], refs: list[dict]) -> tuple[list[tuple[dict, dict]], int, int]:
    """Greedy one-to-one matching of detected rep bottom_frame to source intervals."""
    unmatched_refs = set(range(len(refs)))
    matched_pairs: list[tuple[dict, dict]] = []
    unmatched_preds = 0
    for rep in sorted(reps, key=lambda r: r['bottom_frame']):
        bottom = rep['bottom_frame']
        choices = [
            i for i in unmatched_refs
            if refs[i]['first_frame_source'] <= bottom <= refs[i]['last_frame_source']
        ]
        if choices:
            idx = min(
                choices,
                key=lambda i: abs(bottom - (refs[i]['first_frame_source'] + refs[i]['last_frame_source']) / 2),
            )
            unmatched_refs.remove(idx)
            matched_pairs.append((rep, refs[idx]))
        else:
            unmatched_preds += 1
    return matched_pairs, len(unmatched_refs), unmatched_preds


def _build_rep_features(rep: dict, signals: dict[str, np.ndarray]) -> dict[str, float | None]:
    """Extract prediction-time kinematic features for a single detected rep."""
    lo, hi = int(rep['start_frame']), int(rep['end_frame'])
    knee_seg = signals['knee'][lo:hi + 1]
    hip_seg = signals['hip'][lo:hi + 1]
    trunk_seg = signals['trunk'][lo:hi + 1]
    vis_seg = signals['min_vis'][lo:hi + 1]

    total_dur = float(rep['total_duration_s'])
    ecc_dur = float(rep['eccentric_duration_s'])
    con_dur = float(rep['concentric_duration_s'])
    pause_dur = float(rep['pause_duration_s'])

    features: dict[str, float | None] = {
        'min_knee_angle': float(rep['min_knee_angle']),
        'knee_rom': float(np.max(knee_seg) - np.min(knee_seg)) if len(knee_seg) else None,
        'min_hip_angle': float(np.min(hip_seg)) if len(hip_seg) else None,
        'hip_rom': float(np.max(hip_seg) - np.min(hip_seg)) if len(hip_seg) else None,
        'trunk_lean_at_bottom': float(rep['trunk_lean_at_bottom']) if rep['trunk_lean_at_bottom'] is not None else None,
        'max_trunk_lean': float(np.max(trunk_seg)) if len(trunk_seg) else None,
        'eccentric_duration_s': ecc_dur,
        'concentric_duration_s': con_dur,
        'pause_duration_s': pause_dur,
        'total_duration_s': total_dur,
        'eccentric_ratio': float(ecc_dur / total_dur) if total_dur > 0 else None,
        'min_visibility_in_rep': float(np.min(vis_seg)) if len(vis_seg) else None,
    }
    for k, v in features.items():
        if v is not None and not np.isfinite(v):
            raise ValueError(f'Non-finite feature {k}: {v}')
    return features


def extract_camera_rep_features(
    *,
    camera: str,
    splits: tuple[str, ...],
    pose_dir: Path,
    output_path: Path,
    data_dir: Path = DATA,
    output_root: Path = OUTPUT,
    model_path: Path | None = None,
) -> dict:
    """Extract per-rep features for one camera across the requested splits."""
    if output_path.exists():
        raise FileExistsError(f'Refusing to overwrite {output_path}')

    video_rows = [json.loads(line) for line in (data_dir / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    quality_path = data_dir / 'quality_review_manifest.jsonl'
    ref_path = quality_path if quality_path.exists() else (data_dir / 'paired_reps_manifest.jsonl')
    ref_rows = [json.loads(line) for line in ref_path.read_text(encoding='utf8').splitlines()]

    subjects = defaultdict(set)
    for row in video_rows:
        subjects[row['subject_id']].add(row['split'])
    if any(len(s) != 1 for s in subjects.values()):
        raise ValueError('Subject split leakage detected in manifest')

    selected_videos = sorted(
        (r for r in video_rows if r['camera'] == camera and r['split'] in splits),
        key=lambda r: (r['split'], r['video_id']),
    )
    if not selected_videos:
        raise ValueError(f'No videos found for camera={camera}, splits={splits}')

    params = _parameters(load_squat_config())
    model_hash = sha256(model_path if model_path is not None else settings.MODEL_PATH)

    records = []
    coverage_by_split: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    label_counts_by_split: dict[str, Counter] = defaultdict(Counter)

    for video in selected_videos:
        video_id, split = video['video_id'], video['split']
        cache_path = pose_dir / f'{video_id}_c{camera}.json'
        if not cache_path.exists():
            raise FileNotFoundError(f'Missing pose cache: {cache_path}')
        cache = json.loads(cache_path.read_text(encoding='utf8'))
        provenance, pose = cache['provenance'], cache['pose']
        expected = {
            'dataset': 'REHAB24-6',
            'video_id': video_id,
            'camera': camera,
            'split': split,
            'video_sha256': sha256(output_root / video['path']),
            'model_sha256': model_hash,
        }
        if any(provenance.get(k) != v for k, v in expected.items()):
            raise ValueError(f'Pose provenance mismatch: {video_id} camera {camera}')
        if pose['total_frames'] != len(pose['frames']) or pose['total_frames'] != video['frame_count']:
            raise ValueError(f'Pose frame count mismatch: {video_id} camera {camera}')

        analysis = analyze_detected_spans(pose, **params, bilateral_supplement=True)
        refs = [r for r in ref_rows if r['video_id'] == video_id and r['camera'] == camera and r['split'] == split]
        matched_pairs, unmatched_refs, unmatched_preds = _match_reps_to_references(analysis['reps'], refs)

        coverage_by_split[split]['reference_reps'] += len(refs)
        coverage_by_split[split]['detected_reps'] += len(analysis['reps'])
        coverage_by_split[split]['matched_reps'] += len(matched_pairs)
        coverage_by_split[split]['unmatched_reference'] += unmatched_refs
        coverage_by_split[split]['unmatched_predictions'] += unmatched_preds

        if analysis['status'] != 'complete':
            coverage_by_split[split]['partial_videos'] += 1
            continue

        side_signals = {side: _compute_side_signals(pose, side) for side in ('left', 'right')}
        for rep, ref in matched_pairs:
            src_side = rep.get('source_side', analysis['dominant_side'])
            features = _build_rep_features(rep, side_signals[src_side])
            label = int(ref['correctness_source'])
            label_counts_by_split[split][str(label)] += 1
            if rep.get('quality_status') != 'no_low_visibility_detected':
                coverage_by_split[split]['needs_review_matched'] += 1
            if rep.get('supplemented'):
                coverage_by_split[split]['supplemented_matched'] += 1

            records.append({
                'sample_id': f'{video_id}_c{camera}_rep_{ref["rep_id"]:02d}',
                'video_id': video_id,
                'subject_id': str(video['subject_id']),
                'camera': camera,
                'split': split,
                'label': label,
                'source_rep_id': int(ref['rep_id']),
                'source_side': src_side,
                'supplemented': bool(rep.get('supplemented', False)),
                'quality_status': rep.get('quality_status'),
                'extra_person': ref.get('extra_person'),
                'mocap_erroneous': ref.get('mocap_erroneous'),
                'cam17_orientation': ref.get('cam17_orientation'),
                'features': features,
            })

    payload = {
        'dataset': 'REHAB24-6',
        'camera': camera,
        'splits': list(splits),
        'feature_names': list(FEATURE_NAMES),
        'pose_model_sha256': model_hash,
        'parameters': {**params, 'bilateral_supplement': True},
        'coverage_by_split': {sp: dict(stats) for sp, stats in sorted(coverage_by_split.items())},
        'label_counts_by_split': {sp: dict(cnt) for sp, cnt in sorted(label_counts_by_split.items())},
        'total_samples': len(records),
        'samples': records,
        'limitations': [
            'correctness_source is a source-level binary label, not a detailed clinical fault diagnosis.',
            'Unmatched reference reps are excluded rather than imputed.',
            'Camera 17 and camera 18 are extracted separately and must not be pooled as independent reps.',
        ],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open('x', encoding='utf8') as out:
        json.dump(payload, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    return {
        'camera': camera,
        'splits': list(splits),
        'total_samples': len(records),
        'coverage_by_split': payload['coverage_by_split'],
        'label_counts_by_split': payload['label_counts_by_split'],
        'output_path': str(output_path),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--camera', required=True, choices=('17', '18'))
    parser.add_argument('--split', choices=('dev', 'test'), default='dev')
    parser.add_argument('--confirm-final-test', action='store_true',
                        help='Required when --split test is selected')
    parser.add_argument('--pose-dir', type=Path, default=ROOT / 'data/outputs/rehab24_pose')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()

    if args.split == 'test' and not args.confirm_final_test:
        parser.error('Pass --confirm-final-test to extract held-out test features.')

    splits = ('train', 'validation') if args.split == 'dev' else ('test',)
    summary = extract_camera_rep_features(
        camera=args.camera,
        splits=splits,
        pose_dir=args.pose_dir,
        output_path=args.output,
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
