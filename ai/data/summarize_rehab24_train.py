"""Recompute development rep counts for baseline and bilateral research candidate.

Both cameras are observations of the same people/reps; none is a test result.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from app.config import settings
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config
from benchmark_rehab24_rep_count import compare_intervals, sha256
from explore_rehab24_dual_side import group_candidates
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / 'rehab24_6'


def conservative_supplements(baseline, other):
    """Keep original reps; add clean non-overlapping other-side candidates for study."""
    accepted = []
    if baseline['status'] != 'complete' or other['status'] != 'complete':
        return accepted
    for candidate in other['reps']:
        if candidate['quality_status'] != 'no_low_visibility_detected':
            continue
        if any(candidate['start_frame'] <= existing['end_frame'] and existing['start_frame'] <= candidate['end_frame']
               for existing in baseline['reps'] + accepted):
            continue
        accepted.append(candidate)
    return accepted


def evaluate(pose, refs, params):
    baseline = analyze_detected_spans(pose, **params)
    sides = {side: analyze_detected_spans(dict(pose, dominant_side=side), **params) for side in ('left', 'right')}
    candidates = []
    for side, result in sides.items():
        for rep in result['reps']:
            row = dict(rep, side=side)
            if result['status'] != 'complete':
                row['quality_status'] = 'needs_review'
            candidates.append(row)
    groups = group_candidates(candidates)
    selected = [g['selected'] for g in groups if g['selected'] is not None]
    selected_review = sum(g['requires_review'] for g in groups if g['selected'] is not None)
    baseline_cmp = compare_intervals(refs, [r['bottom_frame'] for r in baseline['reps']])
    alternative_cmp = compare_intervals(refs, [r['bottom_frame'] for r in selected])
    other = sides['right' if baseline['dominant_side'] == 'left' else 'left']
    supplements = conservative_supplements(baseline, other)
    augmented_cmp = compare_intervals(refs, [r['bottom_frame'] for r in baseline['reps'] + supplements])
    baseline_unmatched = [r for r in refs if not any(r['first_frame_source'] <= p['bottom_frame'] <= r['last_frame_source'] for p in baseline['reps'])]
    return {'baseline': {'side': baseline['dominant_side'], 'coverage': baseline['status'], 'comparison': baseline_cmp,
                         'rep_quality': dict(Counter(r['quality_status'] for r in baseline['reps'])),
                         'missed_orientation_cam17': dict(Counter(r['cam17_orientation'] for r in baseline_unmatched))},
            'exploratory_bilateral': {'coverage_by_side': {side: r['status'] for side, r in sides.items()},
                                      'comparison': alternative_cmp, 'selected_requiring_review': selected_review,
                                      'groups_requiring_review': sum(g['requires_review'] for g in groups),
                                      'unselected_groups': sum(g['selected'] is None for g in groups)},
            'exploratory_supplements': {'comparison': augmented_cmp, 'added_candidates': len(supplements)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pose-dir', type=Path, default=ROOT / 'data/outputs/rehab24_pose')
    parser.add_argument('--split', choices=('train', 'validation'), default='train',
                        help='Validation must be explicitly selected; test is not supported')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError(f'Refusing to overwrite {args.output}')
    rows = [json.loads(line) for line in (DATA / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    video_rows = [json.loads(line) for line in (DATA / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    train_videos = sorted((r for r in video_rows if r['split'] == args.split), key=lambda r: (r['video_id'], r['camera']))
    if not train_videos:
        raise ValueError('No videos in selected split')
    subjects = defaultdict(set)
    for row in video_rows:
        subjects[row['subject_id']].add(row['split'])
    if any(len(splits) != 1 for splits in subjects.values()):
        raise ValueError('Subject split leakage')
    params = _parameters(load_squat_config())
    model_hash = sha256(settings.MODEL_PATH)
    reports = []
    for video in train_videos:
        video_id, camera = video['video_id'], video['camera']
        cache = json.loads((args.pose_dir / f'{video_id}_c{camera}.json').read_text(encoding='utf8'))
        provenance, pose = cache['provenance'], cache['pose']
        expected = {'dataset': 'REHAB24-6', 'video_id': video_id, 'camera': camera, 'split': args.split,
                    'video_sha256': sha256(OUTPUT / video['path']), 'model_sha256': model_hash}
        if any(provenance.get(key) != value for key, value in expected.items()):
            raise ValueError(f'Pose provenance mismatch: {video_id} camera {camera}')
        if pose['total_frames'] != len(pose['frames']) or pose['total_frames'] != video['frame_count']:
            raise ValueError(f'Pose frame count mismatch: {video_id} camera {camera}')
        refs = [r for r in rows if r['video_id'] == video_id and r['camera'] == camera and r['split'] == args.split]
        if not refs:
            raise ValueError(f'No train refs for {video_id} camera {camera}')
        result = evaluate(pose, refs, params)
        reports.append({'video_id': video_id, 'subject_id': video['subject_id'], 'camera': camera, **result})
        print(f'Analyzed {video_id} camera {camera}', flush=True)
    totals = {}
    for mode in ('baseline', 'exploratory_bilateral', 'exploratory_supplements'):
        fields = ('reference_reps', 'predicted_reps', 'matched', 'unmatched_reference', 'unmatched_predictions')
        totals[mode] = {field: sum(r[mode]['comparison'][field] for r in reports) for field in fields}
    payload = {'split': args.split, 'subjects': len({r['subject_id'] for r in reports}), 'video_cameras': len(reports),
               'parameters': params, 'pose_model_sha256': model_hash, 'totals': totals, 'videos': reports,
               'limitations': ['Rep-camera rows are not independent repetitions.',
                               'Frame alignment and endpoint convention are not verified.',
                               'Train results are exploratory and cannot establish generalization.',
                               'Visibility flags and candidate disagreements must not be ignored.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as out:
        json.dump(payload, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    print(json.dumps(totals, indent=2), flush=True)


if __name__ == '__main__':
    main()
