"""One-time final evaluation on the held-out REHAB24-6 test split.

Requires explicit --confirm-final-test flag, verifies video/model SHA-256 provenance,
runs baseline and frozen conservative_supplements once, and refuses to overwrite.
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
from benchmark_rehab24_rep_count import ProgressPoseEngine, compare_intervals, sha256
from prepare_squat_datasets import OUTPUT
from summarize_rehab24_train import conservative_supplements

DATA = OUTPUT / 'rehab24_6'


def evaluate_video_pose(pose: dict, refs: list[dict], params: dict) -> dict:
    """Evaluate baseline vs conservative_supplements on one test video pose."""
    baseline = analyze_detected_spans(pose, **params)
    other_side = 'right' if baseline['dominant_side'] == 'left' else 'left'
    other = analyze_detected_spans(dict(pose, dominant_side=other_side), **params)
    supplements = conservative_supplements(baseline, other)

    base_cmp = compare_intervals(refs, [r['bottom_frame'] for r in baseline['reps']])
    supp_reps = baseline['reps'] + supplements
    supp_cmp = compare_intervals(refs, [r['bottom_frame'] for r in supp_reps])
    base_unmatched = [
        r for r in refs
        if not any(r['first_frame_source'] <= p['bottom_frame'] <= r['last_frame_source'] for p in baseline['reps'])
    ]
    return {
        'baseline': {
            'side': baseline['dominant_side'],
            'coverage': baseline['status'],
            'comparison': base_cmp,
            'rep_quality': dict(Counter(r['quality_status'] for r in baseline['reps'])),
            'missed_orientation_cam17': dict(Counter(r['cam17_orientation'] for r in base_unmatched)),
        },
        'conservative_supplements': {
            'other_side': other_side,
            'other_coverage': other['status'],
            'comparison': supp_cmp,
            'added_candidates': len(supplements),
            'rep_quality': dict(Counter(r['quality_status'] for r in supp_reps)),
        },
    }


def check_acceptance_criteria(cameras: list[dict]) -> dict:
    """Apply pre-registered Go/No-Go criteria per camera without tuning."""
    no_regression = all(
        c['conservative_supplements']['comparison']['matched'] >= c['baseline']['comparison']['matched']
        for c in cameras
    )
    no_extra_fp = all(
        c['conservative_supplements']['comparison']['unmatched_predictions']
        <= c['baseline']['comparison']['unmatched_predictions']
        for c in cameras
    )
    improved_any = any(
        c['conservative_supplements']['comparison']['matched'] > c['baseline']['comparison']['matched']
        for c in cameras
    )
    decision = 'GO_FEATURE_FLAG' if (no_regression and no_extra_fp and improved_any) else 'NO_GO_KEEP_BASELINE'
    return {
        'decision': decision,
        'no_regression_matched': no_regression,
        'no_extra_unmatched_predictions': no_extra_fp,
        'improved_any_camera': improved_any,
    }


def run_final_test_evaluation(
    *,
    pose_dir: Path,
    output_path: Path,
    data_dir: Path = DATA,
    output_root: Path = OUTPUT,
    model_path: Path | None = None,
    engine_factory=None,
) -> dict:
    """Run one-time held-out test evaluation with full provenance and no overwrite."""
    if output_path.exists():
        raise FileExistsError(f'Refusing to overwrite {output_path}')

    video_rows = [json.loads(line) for line in (data_dir / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    rep_rows = [json.loads(line) for line in (data_dir / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]

    subjects = defaultdict(set)
    for row in video_rows:
        subjects[row['subject_id']].add(row['split'])
    if any(len(splits) != 1 for splits in subjects.values()):
        raise ValueError('Subject split leakage detected in manifest')

    test_videos = sorted((r for r in video_rows if r['split'] == 'test'), key=lambda r: (r['video_id'], r['camera']))
    if not test_videos:
        raise ValueError('No test videos found in manifest')

    resolved_model = Path(model_path if model_path is not None else settings.MODEL_PATH)
    model_hash = sha256(resolved_model)
    params = _parameters(load_squat_config())
    pose_dir.mkdir(parents=True, exist_ok=True)

    camera_reports = []
    for video in test_videos:
        video_id, camera = video['video_id'], video['camera']
        video_file = output_root / video['path']
        video_hash = sha256(video_file)
        cache_path = pose_dir / f'{video_id}_c{camera}.json'

        if cache_path.exists():
            cache = json.loads(cache_path.read_text(encoding='utf8'))
            prov, pose = cache['provenance'], cache['pose']
            expected = {'dataset': 'REHAB24-6', 'video_id': video_id, 'camera': camera,
                        'split': 'test', 'video_sha256': video_hash, 'model_sha256': model_hash}
            if any(prov.get(k) != v for k, v in expected.items()):
                raise ValueError(f'Test pose provenance mismatch: {video_id} camera {camera}')
        else:
            from dataclasses import asdict
            engine = engine_factory(resolved_model) if engine_factory else ProgressPoseEngine(model_path=str(resolved_model))
            extraction = engine.extract_from_video(str(video_file))
            if extraction.total_frames != video['frame_count']:
                raise ValueError(f'Decoded frame count mismatch for {video_id} c{camera}')
            prov = {'dataset': 'REHAB24-6', 'video_id': video_id, 'camera': camera,
                    'split': 'test', 'video_sha256': video_hash, 'model_sha256': model_hash,
                    'pose_model': resolved_model.name}
            pose = asdict(extraction)
            with cache_path.open('x', encoding='utf8') as cache_out:
                json.dump({'provenance': prov, 'pose': pose}, cache_out, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
                cache_out.write('\n')

        refs = [r for r in rep_rows if r['video_id'] == video_id and r['camera'] == camera and r['split'] == 'test']
        if not refs:
            raise ValueError(f'No test reference intervals for {video_id} camera {camera}')
        res = evaluate_video_pose(pose, refs, params)
        camera_reports.append({'video_id': video_id, 'subject_id': video['subject_id'], 'camera': camera,
                               'video_sha256': video_hash, **res})

    criteria = check_acceptance_criteria(camera_reports)
    payload = {
        'split': 'test',
        'subjects': len({c['subject_id'] for c in camera_reports}),
        'video_cameras': len(camera_reports),
        'parameters': params,
        'pose_model_sha256': model_hash,
        'cameras': camera_reports,
        'acceptance_evaluation': criteria,
        'limitations': [
            'Held-out test split contains 1 subject observed by 2 cameras; cameras are not independent reps.',
            'Source annotations provide start/end intervals without bottom-frame labels.',
            'Frame alignment and endpoint convention remain unverified.',
        ],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open('x', encoding='utf8') as out:
        json.dump(payload, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    return payload


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--confirm-final-test', action='store_true',
                        help='Required acknowledgment to run the one-time held-out test evaluation')
    parser.add_argument('--pose-dir', type=Path, default=ROOT / 'data/outputs/rehab24_pose')
    parser.add_argument('--output', type=Path, default=ROOT / 'data/outputs/rehab24_benchmark/test_final_evaluation.json')
    args = parser.parse_args()
    if not args.confirm_final_test:
        parser.error('Pass --confirm-final-test to run the one-time held-out test evaluation.')
    payload = run_final_test_evaluation(pose_dir=args.pose_dir, output_path=args.output)
    print(json.dumps({'acceptance_evaluation': payload['acceptance_evaluation'],
                      'cameras': [{'camera': c['camera'],
                                   'baseline': c['baseline']['comparison'],
                                   'conservative_supplements': c['conservative_supplements']['comparison'],
                                   'added_candidates': c['conservative_supplements']['added_candidates']}
                                  for c in payload['cameras']]}, indent=2))


if __name__ == '__main__':
    main()
