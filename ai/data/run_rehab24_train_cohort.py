"""Incrementally extract train-only REHAB24 poses and diagnostics.

Long-running CPU task. Re-running validates and skips existing results.
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'backend'))
from app.config import settings
from app.core.pipeline import _parameters, load_squat_config
from benchmark_rehab24_rep_count import sha256
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / 'rehab24_6'
ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--max-new', type=int, default=None, help='Stop after this many new pose extractions')
    args = parser.parse_args()
    if args.max_new is not None and args.max_new < 0:
        parser.error('--max-new must be nonnegative')
    videos = [json.loads(x) for x in (DATA / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    train = sorted((r for r in videos if r['split'] == 'train'), key=lambda r: (r['video_id'], r['camera']))
    if not train:
        raise ValueError('No train videos')
    if any(not re.fullmatch(r'PM_\d+', r['video_id']) or r['camera'] not in ('17', '18') for r in train):
        raise ValueError('Unexpected video ID or camera')
    model_hash = sha256(settings.MODEL_PATH)
    pose_dir = ROOT / 'data/outputs/rehab24_pose'
    report_dir = ROOT / 'data/outputs/rehab24_benchmark'
    created = 0
    for row in train:
        video_id, camera = row['video_id'], row['camera']
        cache = pose_dir / f'{video_id}_c{camera}.json'
        report = report_dir / f'{video_id}_c{camera}_diagnostics.json'
        if not cache.exists():
            if args.max_new is not None and created >= args.max_new:
                print('Reached --max-new; stop safely.', flush=True)
                break
            command = [sys.executable, str(ROOT / 'ai/data/extract_rehab24_pose.py'), '--video-id', video_id,
                       '--camera', camera, '--output', str(cache)]
            print(f'Extracting {video_id} camera {camera}', flush=True)
            subprocess.run(command, check=True, cwd=ROOT)
            created += 1
        existing = json.loads(cache.read_text(encoding='utf8'))
        provenance = existing['provenance']
        expected = {'dataset': 'REHAB24-6', 'video_id': video_id, 'camera': camera, 'split': 'train',
                    'video_sha256': sha256(OUTPUT / row['path']), 'model_sha256': model_hash}
        if any(provenance.get(key) != value for key, value in expected.items()):
            raise ValueError(f'Cache provenance mismatch, not overwritten: {cache}')
        if existing['pose']['total_frames'] != len(existing['pose']['frames']) or existing['pose']['total_frames'] != row['frame_count']:
            raise ValueError(f'Cache frame mismatch, not overwritten: {cache}')
        del existing
        if report.exists():
            previous = json.loads(report.read_text(encoding='utf8'))
            if previous.get('provenance') != provenance or previous.get('parameters') != _parameters(load_squat_config()):
                raise ValueError(f'Existing diagnostics provenance or config mismatch: {report}')
            print(f'Validated existing {video_id} camera {camera}', flush=True)
        else:
            command = [sys.executable, str(ROOT / 'ai/data/diagnose_rehab24_rep_gaps.py'), str(cache), '--output', str(report)]
            subprocess.run(command, check=True, cwd=ROOT)
    print(f'New caches created: {created}', flush=True)


if __name__ == '__main__':
    main()
