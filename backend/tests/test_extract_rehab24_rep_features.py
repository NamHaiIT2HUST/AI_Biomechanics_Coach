import importlib.util
import json
from pathlib import Path
import sys

import pytest

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('extract_rehab24_rep_features', DATA_DIR / 'extract_rehab24_rep_features.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def _make_pose(frame_count: int = 60, fps: float = 30.0, width: int = 160, height: int = 120):
    frames = []
    for i in range(frame_count):
        t = abs(i - 30) / 22.0
        knee_x = 0.50 if t >= 1.0 else 0.50 + 0.25 * (1.0 - t)
        landmarks = [
            {'id': 11, 'name': 'left_shoulder', 'x': 0.50, 'y': 0.25, 'z': 0.0, 'visibility': 0.90},
            {'id': 12, 'name': 'right_shoulder', 'x': 0.52, 'y': 0.25, 'z': 0.0, 'visibility': 0.95},
            {'id': 23, 'name': 'left_hip', 'x': 0.50, 'y': 0.50, 'z': 0.0, 'visibility': 0.90},
            {'id': 24, 'name': 'right_hip', 'x': 0.52, 'y': 0.50, 'z': 0.0, 'visibility': 0.95},
            {'id': 25, 'name': 'left_knee', 'x': knee_x, 'y': 0.70, 'z': 0.0, 'visibility': 0.90},
            {'id': 26, 'name': 'right_knee', 'x': knee_x + 0.02, 'y': 0.70, 'z': 0.0, 'visibility': 0.95},
            {'id': 27, 'name': 'left_ankle', 'x': 0.50, 'y': 0.90, 'z': 0.0, 'visibility': 0.90},
            {'id': 28, 'name': 'right_ankle', 'x': 0.52, 'y': 0.90, 'z': 0.0, 'visibility': 0.95},
        ]
        frames.append({'frame_idx': i, 'timestamp_ms': i * 1000.0 / fps, 'is_detected': True, 'landmarks': landmarks})
    return {'fps': fps, 'width': width, 'height': height, 'total_frames': frame_count, 'frames': frames}


def test_extract_camera_rep_features_separates_metadata_and_refuses_overwrite(tmp_path):
    output_root = tmp_path / 'ext'
    data_dir = output_root / 'rehab24_6'
    pose_dir = tmp_path / 'pose'
    data_dir.mkdir(parents=True)
    pose_dir.mkdir()
    model_file = tmp_path / 'model.task'
    model_file.write_bytes(b'model')
    video_file = output_root / 'rehab24_6/videos/PM_901-Camera17-30fps.mp4'
    video_file.parent.mkdir(parents=True)
    video_file.write_bytes(b'video')

    (data_dir / 'videos_manifest.jsonl').write_text(
        json.dumps({'video_id': 'PM_901', 'subject_id': '2', 'camera': '17', 'split': 'train',
                    'path': 'rehab24_6/videos/PM_901-Camera17-30fps.mp4', 'frame_count': 60}) + '\n',
        encoding='utf8',
    )
    (data_dir / 'quality_review_manifest.jsonl').write_text(
        '\n'.join([
            json.dumps({'video_id': 'PM_901', 'subject_id': '2', 'camera': '17', 'split': 'train',
                        'rep_id': 1, 'first_frame_source': 5, 'last_frame_source': 55,
                        'correctness_source': 1, 'cam17_orientation': 'side', 'extra_person': 0, 'mocap_erroneous': False}),
            # Second reference rep has no detected motion -> stays unmatched, never imputed to zero.
            json.dumps({'video_id': 'PM_901', 'subject_id': '2', 'camera': '17', 'split': 'train',
                        'rep_id': 2, 'first_frame_source': 56, 'last_frame_source': 59,
                        'correctness_source': 0, 'cam17_orientation': 'side', 'extra_person': 0, 'mocap_erroneous': False}),
        ]) + '\n',
        encoding='utf8',
    )
    cache = {
        'provenance': {
            'dataset': 'REHAB24-6', 'video_id': 'PM_901', 'camera': '17', 'split': 'train',
            'video_sha256': module.sha256(video_file), 'model_sha256': module.sha256(model_file),
        },
        'pose': _make_pose(60),
    }
    (pose_dir / 'PM_901_c17.json').write_text(json.dumps(cache), encoding='utf8')

    out_path = tmp_path / 'features.json'
    summary = module.extract_camera_rep_features(
        camera='17', splits=('train',), pose_dir=pose_dir, output_path=out_path,
        data_dir=data_dir, output_root=output_root, model_path=model_file,
    )
    assert summary['total_samples'] == 1
    assert summary['coverage_by_split']['train']['unmatched_reference'] == 1

    payload = json.loads(out_path.read_text(encoding='utf8'))
    sample = payload['samples'][0]
    assert sample['label'] == 1
    assert set(sample['features'].keys()) == set(module.FEATURE_NAMES)
    for forbidden in ('video_id', 'subject_id', 'split', 'label', 'cam17_orientation', 'extra_person'):
        assert forbidden not in sample['features']

    with pytest.raises(FileExistsError):
        module.extract_camera_rep_features(
            camera='17', splits=('train',), pose_dir=pose_dir, output_path=out_path,
            data_dir=data_dir, output_root=output_root, model_path=model_file,
        )


def test_extract_camera_rep_features_rejects_provenance_mismatch(tmp_path):
    output_root = tmp_path / 'ext'
    data_dir = output_root / 'rehab24_6'
    pose_dir = tmp_path / 'pose'
    data_dir.mkdir(parents=True)
    pose_dir.mkdir()
    model_file = tmp_path / 'model.task'
    model_file.write_bytes(b'model')
    video_file = output_root / 'rehab24_6/videos/PM_901-Camera17-30fps.mp4'
    video_file.parent.mkdir(parents=True)
    video_file.write_bytes(b'video')

    (data_dir / 'videos_manifest.jsonl').write_text(
        json.dumps({'video_id': 'PM_901', 'subject_id': '2', 'camera': '17', 'split': 'train',
                    'path': 'rehab24_6/videos/PM_901-Camera17-30fps.mp4', 'frame_count': 60}) + '\n',
        encoding='utf8',
    )
    (data_dir / 'quality_review_manifest.jsonl').write_text('', encoding='utf8')
    cache = {
        'provenance': {
            'dataset': 'REHAB24-6', 'video_id': 'PM_901', 'camera': '17', 'split': 'train',
            'video_sha256': 'wrong', 'model_sha256': module.sha256(model_file),
        },
        'pose': _make_pose(60),
    }
    (pose_dir / 'PM_901_c17.json').write_text(json.dumps(cache), encoding='utf8')

    with pytest.raises(ValueError, match='provenance mismatch'):
        module.extract_camera_rep_features(
            camera='17', splits=('train',), pose_dir=pose_dir, output_path=tmp_path / 'out.json',
            data_dir=data_dir, output_root=output_root, model_path=model_file,
        )
