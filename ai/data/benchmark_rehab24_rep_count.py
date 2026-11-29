"""Exploratory train-only comparison of pipeline reps with source intervals.

Source has no bottom labels. Interval matching is approximate until frame
indexing and synchronization have been independently verified.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from app.core.pipeline import analyze_squat_video
from app.config import settings
from app.core.pose import PoseEngine
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / 'rehab24_6'


def sha256(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


class ProgressPoseEngine(PoseEngine):
    def extract_from_video(self, video_path, **kwargs):
        def progress(current, total):
            if current == 1 or current % 300 == 0 or current == total:
                print(f'Pose: {current}/{total} frames', flush=True)
        return super().extract_from_video(video_path, progress_callback=progress, **kwargs)


def compare_intervals(references, bottoms):
    """Greedy one-to-one matching; boundaries are provisional inclusive source indices."""
    unmatched = set(range(len(references)))
    matches = 0
    for bottom in sorted(bottoms):
        choices = [i for i in unmatched if references[i]['first_frame_source'] <= bottom <= references[i]['last_frame_source']]
        if choices:
            index = min(choices, key=lambda i: abs(bottom - (references[i]['first_frame_source'] + references[i]['last_frame_source']) / 2))
            unmatched.remove(index)
            matches += 1
    return {'reference_reps': len(references), 'predicted_reps': len(bottoms), 'matched': matches,
            'unmatched_reference': len(references) - matches, 'unmatched_predictions': len(bottoms) - matches}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--video-id', required=True)
    parser.add_argument('--camera', required=True, choices=('17', '18'))
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError(f'Refusing to overwrite {args.output}')
    rows = [json.loads(line) for line in (DATA / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    refs = [r for r in rows if r['video_id'] == args.video_id and r['camera'] == args.camera]
    if not refs or any(r['split'] != 'train' for r in refs):
        raise ValueError('Only existing train videos are eligible for this exploratory run')
    # Orientation changes within recordings, so never claim a verified side view.
    video_path = OUTPUT / refs[0]['video_path']
    video_sha256 = sha256(video_path)
    model_sha256 = sha256(settings.MODEL_PATH)
    result = analyze_squat_video(video_path, camera_view='unknown', engine=ProgressPoseEngine(model_path=str(settings.MODEL_PATH)))
    bottoms = [r['bottom_frame'] for r in result['reps']]
    comparison = compare_intervals(refs, bottoms)
    report = {'video_id': args.video_id, 'camera': args.camera, 'split': 'train',
              'video_sha256': video_sha256, 'pose_model_sha256': model_sha256,
              'comparison': comparison, 'pipeline': result,
              'limitations': ['Exploratory only; source frame indexing and synchronization unverified.',
                              'Source intervals are not bottom-frame labels.',
                              'Camera orientation can change during a recording.',
                              'Counts from partial coverage cannot establish whole-video accuracy.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as file:
        json.dump(report, file, indent=2, ensure_ascii=False, allow_nan=False)
        file.write('\n')
    print(json.dumps({'coverage_status': result['coverage']['status'], **comparison}, indent=2))


if __name__ == '__main__':
    main()
