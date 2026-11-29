"""Explore apparent frame offsets against projected mocap in train data only.

This is not ground truth synchronization: anatomical differences, pose-model
latency, tracking errors and camera calibration can bias the comparison.
"""
import argparse
import json
from pathlib import Path

import numpy as np

from diagnose_rehab24_rep_gaps import DATA, sha256
from app.config import settings
from prepare_squat_datasets import OUTPUT

# Approximate anatomical correspondences, not identical landmark definitions.
JOINTS = [('left_hip', 16), ('left_knee', 17), ('left_ankle', 18),
          ('right_hip', 21), ('right_knee', 22), ('right_ankle', 23)]


def compare_offsets(observed, reference, visibility, width, height, offsets=range(-3, 4), min_visibility=0.7):
    """Use equal interior frames at every offset to avoid boundary selection bias."""
    observed, reference, visibility = map(np.asarray, (observed, reference, visibility))
    if observed.ndim != 3 or reference.ndim != 3 or observed.shape[1:] != reference.shape[1:] or observed.shape[2] != 2 or visibility.shape != observed.shape[:2]:
        raise ValueError('Incompatible arrays')
    offsets = list(offsets)
    if not offsets or width <= 0 or height <= 0 or not 0 <= min_visibility <= 1:
        raise ValueError('Invalid parameters')
    first = max(0, -min(offsets))
    last = min(len(observed), len(reference) - max(offsets))
    if first >= last:
        raise ValueError('Not enough frames')
    observed = observed[first:last]
    visibility = visibility[first:last]
    valid = (np.isfinite(observed).all(axis=2) & np.isfinite(visibility)
             & (visibility >= min_visibility) & (visibility <= 1)
             & (observed[..., 0] >= 0) & (observed[..., 0] < width)
             & (observed[..., 1] >= 0) & (observed[..., 1] < height))
    refs = [reference[first + offset:last + offset] for offset in offsets]
    for ref in refs:
        valid &= (np.isfinite(ref).all(axis=2) & (ref[..., 0] >= 0) & (ref[..., 0] < width)
                  & (ref[..., 1] >= 0) & (ref[..., 1] < height))
    n = int(np.count_nonzero(valid))
    if not n:
        raise ValueError('No valid jointly visible points')
    diagonal = float(np.hypot(width, height))
    result = []
    for offset, ref in zip(offsets, refs):
        errors = np.linalg.norm(observed - ref, axis=2)[valid] / diagonal
        result.append({'reference_index_minus_video_index': offset, 'points': n,
                       'median_normalized_error': float(np.median(errors)),
                       'mean_normalized_error': float(np.mean(errors))})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError(f'Refusing to overwrite {args.output}')
    cache = json.loads(args.cache.read_text(encoding='utf8'))
    provenance, pose = cache['provenance'], cache['pose']
    if provenance.get('dataset') != 'REHAB24-6' or provenance.get('split') != 'train':
        raise ValueError('Train-only REHAB24-6 pose cache required')
    rows = [json.loads(line) for line in (DATA / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    refs = [r for r in rows if r['video_id'] == provenance['video_id'] and r['camera'] == provenance['camera']]
    if not refs or any(r['split'] != 'train' for r in refs):
        raise ValueError('Train reference not found')
    if provenance['video_sha256'] != sha256(OUTPUT / refs[0]['video_path']) or provenance['model_sha256'] != sha256(settings.MODEL_PATH):
        raise ValueError('Pose cache provenance does not match current video/model')
    if pose['total_frames'] != len(pose['frames']):
        raise ValueError('Pose frame count mismatch')
    coords = np.full((len(pose['frames']), len(JOINTS), 2), np.nan)
    visibility = np.full((len(pose['frames']), len(JOINTS)), np.nan)
    for index, frame in enumerate(pose['frames']):
        if frame.get('frame_idx') != index:
            raise ValueError('Frame indices must be contiguous')
        points = {p.get('name'): p for p in frame.get('landmarks', [])}
        for joint, (name, _) in enumerate(JOINTS):
            if frame.get('is_detected') and name in points:
                point = points[name]
                coords[index, joint] = (float(point['x']) * pose['width'], float(point['y']) * pose['height'])
                visibility[index, joint] = float(point.get('visibility', 0))
    mocap = np.load(OUTPUT / refs[0]['joints_2d_path'], allow_pickle=False, mmap_mode='r')
    if mocap.ndim != 3 or mocap.shape[1:] != (26, 2):
        raise ValueError('Unexpected reference array shape')
    metrics = compare_offsets(coords, mocap[:, [index for _, index in JOINTS], :], visibility, pose['width'], pose['height'])
    report = {'provenance': provenance, 'joints': JOINTS, 'metrics': metrics,
              'limitations': ['Exploratory only: approximate joint mapping and different pose systems.',
                              'Model latency, camera calibration and systematic errors confound offset.',
                              'A best score does not verify ground-truth frame alignment.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as out:
        json.dump(report, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    print(json.dumps(metrics, indent=2))


if __name__ == '__main__':
    main()
