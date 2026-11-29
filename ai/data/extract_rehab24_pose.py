"""Cache development MediaPipe poses for repeatable, non-production diagnostics."""
import argparse
from dataclasses import asdict
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from app.config import settings
from benchmark_rehab24_rep_count import ProgressPoseEngine
from prepare_squat_datasets import OUTPUT

DATA = OUTPUT / 'rehab24_6'


def sha256(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--video-id', required=True)
    parser.add_argument('--camera', required=True, choices=('17', '18'))
    parser.add_argument('--split', choices=('train', 'validation'), default='train',
                        help='Validation must be explicitly selected; test is not supported')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError(f'Refusing to overwrite {args.output}')
    videos = [json.loads(x) for x in (DATA / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    rows = [r for r in videos if r['video_id'] == args.video_id and r['camera'] == args.camera]
    if len(rows) != 1 or rows[0]['split'] != args.split:
        raise ValueError('Video does not belong to the selected development split')
    video = OUTPUT / rows[0]['path']
    model = Path(settings.MODEL_PATH)
    provenance = {'dataset': 'REHAB24-6', 'video_id': args.video_id, 'camera': args.camera,
                  'split': args.split, 'video_sha256': sha256(video), 'model_sha256': sha256(model),
                  'pose_model': model.name}
    extraction = ProgressPoseEngine(model_path=str(model)).extract_from_video(str(video))
    if extraction.total_frames != rows[0]['frame_count']:
        raise ValueError('Decoded frame count differs from manifest; cache not created')
    result = {'provenance': provenance, 'pose': asdict(extraction)}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8') as out:
        json.dump(result, out, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
        out.write('\n')
    print(f'Pose cache saved: {args.output}', flush=True)


if __name__ == '__main__':
    main()
