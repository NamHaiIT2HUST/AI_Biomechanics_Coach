"""Inspect train-only knee signals and missed source intervals; no threshold tuning."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from app.config import settings
from app.core.geometry import calculate_angle_2d
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config
from app.core.smoothing import smooth_signal_1d
from benchmark_rehab24_rep_count import compare_intervals
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / 'rehab24_6'


def sha256(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def knee_signal(pose, side):
    width, height = pose['width'], pose['height']
    values, visibilities = [], []
    for frame in pose['frames']:
        points = {p.get('name'): p for p in frame.get('landmarks', [])}
        names = [side + '_' + joint for joint in ('hip', 'knee', 'ankle')]
        if not frame.get('is_detected') or any(name not in points for name in names):
            return None, None
        coords = [(float(points[n]['x']) * width, float(points[n]['y']) * height) for n in names]
        if not np.isfinite(coords).all() or any(np.linalg.norm(np.asarray(a) - b) < 1e-7 for a, b in zip(coords, coords[1:])):
            return None, None
        values.append(calculate_angle_2d(*coords))
        visibilities.append(min(float(points[n].get('visibility', 0)) for n in names))
    return smooth_signal_1d(values), np.asarray(visibilities)


def inspect(pose, references, parameters):
    sides = {}
    for side in ('left', 'right'):
        side_pose = dict(pose, dominant_side=side)
        result = analyze_detected_spans(side_pose, **parameters)
        bottoms = [r['bottom_frame'] for r in result['reps']]
        signal, visibility = knee_signal(pose, side)
        intervals = []
        for ref in references:
            first, last = ref['first_frame_source'], ref['last_frame_source']
            if first < 0 or last < first or last >= len(pose['frames']):
                raise ValueError('Reference interval outside cached video')
            item = {'rep_id': ref['rep_id'], 'first_frame_source': first, 'last_frame_source': last,
                    'cam17_orientation': ref['cam17_orientation'],
                    'matched': any(first <= frame <= last for frame in bottoms)}
            if signal is not None:
                segment = signal[first:last + 1]
                before = signal[max(0, first - 30):first + 1]
                after = signal[last:min(len(signal), last + 31)]
                item.update(min_knee_deg=float(np.min(segment)),
                            max_knee_deg=float(np.max(segment)),
                            min_visibility=float(np.min(visibility[first:last + 1])),
                            standing_before=bool(np.any(before >= parameters['standing_threshold'])),
                            standing_after=bool(np.any(after >= parameters['standing_threshold'])))
            intervals.append(item)
        sides[side] = {'coverage_status': result['status'], 'comparison': compare_intervals(references, bottoms),
                       'rep_quality_status_counts': dict(Counter(r['quality_status'] for r in result['reps'])),
                       'low_visibility_frames': result['low_visibility_frames'],
                       'intervals': intervals}
    return sides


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
        raise ValueError('Only a REHAB24-6 train pose cache may be analyzed')
    rows = [json.loads(x) for x in (DATA / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    refs = [r for r in rows if r['video_id'] == provenance['video_id'] and r['camera'] == provenance['camera']]
    if not refs or any(r['split'] != 'train' for r in refs):
        raise ValueError('No matching train references')
    if provenance['video_sha256'] != sha256(OUTPUT / refs[0]['video_path']) or provenance['model_sha256'] != sha256(settings.MODEL_PATH):
        raise ValueError('Pose cache provenance does not match current video/model')
    if pose['total_frames'] != len(pose['frames']):
        raise ValueError('Pose frame count mismatch')
    result = {'provenance': provenance, 'parameters': _parameters(load_squat_config()),
              'sides': inspect(pose, refs, _parameters(load_squat_config())),
              'limitations': ['Source frame alignment and boundary convention are unverified.',
                              'Two sides are exploratory diagnostics, not a validated side-selection rule.',
                              'Minima and boundary flags are observations, not causal explanations.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as out:
        json.dump(result, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    print(json.dumps({k: v['comparison'] for k, v in result['sides'].items()}, indent=2))


if __name__ == '__main__':
    main()
