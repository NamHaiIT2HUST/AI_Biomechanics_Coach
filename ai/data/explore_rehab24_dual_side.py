"""Group bilateral rep candidates for offline review, never production scoring.

This experiment never consults reference labels when selecting candidates.
Groups with low-visibility candidates or ambiguous overlap require review.
"""
import argparse
from collections import Counter
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'backend'))

from app.config import settings
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config
from benchmark_rehab24_rep_count import compare_intervals
from diagnose_rehab24_rep_gaps import DATA, sha256
from prepare_squat_datasets import OUTPUT


def group_candidates(candidates):
    """Group overlapping time intervals; overlapping clusters may be ambiguous."""
    groups = []
    for item in sorted(candidates, key=lambda x: (x['start_frame'], x['end_frame'], x['side'])):
        if not groups or item['start_frame'] > groups[-1]['end_frame']:
            groups.append({'start_frame': item['start_frame'], 'end_frame': item['end_frame'], 'items': [item]})
        else:
            groups[-1]['end_frame'] = max(groups[-1]['end_frame'], item['end_frame'])
            groups[-1]['items'].append(item)
    results = []
    for group in groups:
        counts = Counter(item['side'] for item in group['items'])
        ambiguous = any(count > 1 for count in counts.values())
        clean = [item for item in group['items'] if item['quality_status'] == 'no_low_visibility_detected']
        # Keep all clean candidates for audit; choose deterministically without source labels.
        choice = min(clean, key=lambda r: (r['low_visibility_in_filter_window'], r['side'])) if clean and not ambiguous else None
        results.append({**group, 'ambiguous_overlap': ambiguous,
                        'disagreement': len(group['items']) > 1 and any(item['quality_status'] != 'no_low_visibility_detected' for item in group['items']),
                        'selected': choice, 'requires_review': ambiguous or len(clean) != len(group['items'])})
    return results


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
    candidates, statuses = [], {}
    for side in ('left', 'right'):
        analysis = analyze_detected_spans(dict(pose, dominant_side=side), **_parameters(load_squat_config()))
        statuses[side] = analysis['status']
        for rep in analysis['reps']:
            item = dict(rep, side=side)
            # A partially covered side cannot establish full count coverage.
            if analysis['status'] != 'complete':
                item['quality_status'] = 'needs_review'
            candidates.append(item)
    groups = group_candidates(candidates)
    selected = [g['selected']['bottom_frame'] for g in groups if g['selected'] is not None]
    without_review = [g['selected']['bottom_frame'] for g in groups if g['selected'] is not None and not g['requires_review']]
    report = {'provenance': provenance, 'coverage_by_side': statuses,
              'comparison_of_selected_candidates': compare_intervals(refs, selected),
              'comparison_of_candidates_without_review': compare_intervals(refs, without_review),
              'groups': groups, 'selected': len(selected),
              'selected_without_review': len(without_review),
              'requires_review': sum(g['requires_review'] for g in groups),
              'limitations': ['Offline exploration only; source frame alignment remains unverified.',
                              'No threshold was tuned using test data or reference labels for selection.',
                              'Candidate selection does not validate exercise quality or biomechanics.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as out:
        json.dump(report, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    print(json.dumps({key: report[key] for key in ('comparison_of_selected_candidates', 'comparison_of_candidates_without_review', 'selected', 'selected_without_review', 'requires_review')}, indent=2))


if __name__ == '__main__':
    main()
