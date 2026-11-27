"""Extract exploratory per-video features from cached development poses.

No video decoding, model training or test-set extraction happens here. Cache
provenance is not assumed: matching metadata cannot prove a pose came from a
particular model or video. Outputs contain subject IDs and stay outside Git.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config


METRICS = ('min_knee_angle', 'trunk_lean_at_bottom', 'eccentric_duration_s',
           'concentric_duration_s', 'total_duration_s')
FEATURE_NAMES = tuple(f'{metric}_{stat}' for metric in METRICS for stat in ('mean', 'std'))


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def select_rows(rows, split):
    """Validate subject separation using metadata; select development side videos."""
    if split not in ('train', 'validation'):
        raise ValueError('Only train or validation may be extracted by this tool')
    subjects = defaultdict(set)
    selected, paths = [], set()
    for row in rows:
        subject, group = row.get('subject'), row.get('split')
        if row.get('dataset') != 'multiview' or not isinstance(subject, str) or not subject or group not in ('train', 'validation', 'test'):
            raise ValueError('Invalid dataset, subject or split metadata')
        subjects[subject].add(group)
        if group != split or row.get('view') != 'side':
            continue
        rel = row.get('path')
        if not isinstance(rel, str) or not rel or row.get('video_label') not in ('good', 'bad') or row.get('label_scope') != 'video':
            raise ValueError('Invalid side-video metadata')
        # Only a single safe basename is used to locate cached pose files.
        video_id = Path(rel).stem
        if not video_id or video_id in paths or not video_id.replace('_', '').replace('-', '').isalnum():
            raise ValueError('Missing, unsafe or duplicate video ID')
        paths.add(video_id)
        selected.append((video_id, row))
    if any(len(splits) != 1 for splits in subjects.values()):
        raise ValueError('Subject occurs in multiple splits')
    if not selected:
        raise ValueError(f'No side videos in {split}')
    return selected


def extract_features(analysis):
    """Conservatively require complete coverage and at least one usable rep."""
    if analysis['status'] != 'complete':
        return None, 'partial_coverage'
    reps = [rep for rep in analysis['reps'] if rep.get('quality_status') == 'no_low_visibility_detected']
    if not reps:
        return None, 'no_usable_reps'
    # Avoid averaging over different rep subsets for different metrics.
    clean = []
    for rep in reps:
        values = [rep.get(metric) for metric in METRICS]
        if all(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) for value in values):
            clean.append(values)
    if not clean:
        return None, 'missing_rep_measurements'
    array = np.asarray(clean, dtype=float)
    features = {}
    for i, metric in enumerate(METRICS):
        features[f'{metric}_mean'] = float(np.mean(array[:, i]))
        features[f'{metric}_std'] = float(np.std(array[:, i]))
    return features, None


def build(rows, pose_dir, split, params):
    output = []
    for video_id, row in select_rows(rows, split):
        entry = {'video_id': video_id, 'subject': row['subject'], 'split': split,
                 'label': row['video_label'], 'label_scope': 'video', 'features': None}
        path = pose_dir / f'{video_id}_pose.json'
        if not path.is_file():
            entry['status'] = 'missing_pose_cache'
            output.append(entry)
            continue
        try:
            pose = json.loads(path.read_text(encoding='utf8'))
            if (len(pose['frames']) != row['frames'] or pose['total_frames'] != row['frames']
                    or abs(float(pose['fps']) - float(row['fps'])) > 0.01
                    or pose['width'] != row['width'] or pose['height'] != row['height']):
                raise ValueError('Pose metadata differs from manifest')
            entry['pose_sha256'] = sha256(path)
            result = analyze_detected_spans(pose, **params)
            features, exclusion = extract_features(result)
            entry['status'] = exclusion or 'eligible'
            entry['features'] = features
            entry['coverage_status'] = result['status']
            entry['detected_reps'] = len(result['reps'])
            entry['usable_reps'] = sum(r.get('quality_status') == 'no_low_visibility_detected' for r in result['reps'])
        except (ValueError, TypeError, KeyError, OSError) as exc:
            entry['status'] = 'invalid_pose_cache'
            entry['error'] = str(exc)
        output.append(entry)
    return {'schema_version': 1, 'split': split, 'feature_names': FEATURE_NAMES,
            'rows': output, 'status_counts': dict(sorted(Counter(x['status'] for x in output).items())),
            'warning': 'Exploratory video-level source labels. Cache origin/model not verified. Not a trained model or independent evaluation.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=ROOT / 'data/external/prepared_squat/multiview_manifest.jsonl')
    parser.add_argument('--pose-dir', type=Path, required=True)
    parser.add_argument('--split', choices=('train', 'validation'), default='train')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Output exists; choose a new path')
    rows = [json.loads(line) for line in args.manifest.read_text(encoding='utf8').splitlines() if line.strip()]
    config = load_squat_config()
    result = build(rows, args.pose_dir, args.split, _parameters(config))
    canonical = json.dumps(config, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf8')
    result['provenance'] = {'manifest_sha256': sha256(args.manifest), 'effective_config_sha256': hashlib.sha256(canonical).hexdigest(),
                            'parameters': _parameters(config), 'pose_cache_source_verified': False,
                            'python': sys.version.split()[0],
                            'source_sha256': {str(path.relative_to(ROOT)): sha256(path) for path in (
                                Path(__file__).resolve(), ROOT / 'backend/app/core/partial_landmark_analysis.py',
                                ROOT / 'backend/app/core/landmark_analysis.py', ROOT / 'backend/app/core/phases.py',
                                ROOT / 'backend/app/core/geometry.py', ROOT / 'backend/app/core/smoothing.py')}}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2, allow_nan=False)
    print(json.dumps({'split': args.split, 'videos': len(result['rows']), 'status_counts': result['status_counts']}))


if __name__ == '__main__':
    main()
