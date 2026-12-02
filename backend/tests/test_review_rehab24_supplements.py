import importlib.util
import json
from pathlib import Path
import sys

import cv2
import numpy as np
import pytest

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('review_rehab24_supplements', DATA_DIR / 'review_rehab24_supplements.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def _make_dummy_video(path: Path, frame_count: int = 60, width: int = 160, height: int = 120, fps: float = 30.0):
    path.parent.mkdir(parents=True, exist_ok=True)
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height))
    for i in range(frame_count):
        frame = np.full((height, width, 3), (i * 4) % 255, dtype=np.uint8)
        writer.write(frame)
    writer.release()


def _make_pose(frame_count: int = 60, fps: float = 30.0, width: int = 160, height: int = 120):
    frames = []
    for i in range(frame_count):
        # Right side stays upright (knee ~ 180 deg) with slightly higher visibility.
        # Left side squats down around frame 30 (knee < 100 deg) for ~1.4s to trigger a supplement candidate.
        t = abs(i - 30) / 22.0
        left_knee_x = 0.50 if t >= 1.0 else 0.50 + 0.25 * (1.0 - t)
        landmarks = [
            {'id': 11, 'name': 'left_shoulder', 'x': 0.50, 'y': 0.25, 'z': 0.0, 'visibility': 0.85, 'presence': 0.9},
            {'id': 12, 'name': 'right_shoulder', 'x': 0.52, 'y': 0.25, 'z': 0.0, 'visibility': 0.95, 'presence': 0.95},
            {'id': 23, 'name': 'left_hip', 'x': 0.50, 'y': 0.50, 'z': 0.0, 'visibility': 0.85, 'presence': 0.9},
            {'id': 24, 'name': 'right_hip', 'x': 0.52, 'y': 0.50, 'z': 0.0, 'visibility': 0.95, 'presence': 0.95},
            {'id': 25, 'name': 'left_knee', 'x': left_knee_x, 'y': 0.70, 'z': 0.0, 'visibility': 0.85, 'presence': 0.9},
            {'id': 26, 'name': 'right_knee', 'x': 0.52, 'y': 0.70, 'z': 0.0, 'visibility': 0.95, 'presence': 0.95},
            {'id': 27, 'name': 'left_ankle', 'x': 0.50, 'y': 0.90, 'z': 0.0, 'visibility': 0.85, 'presence': 0.9},
            {'id': 28, 'name': 'right_ankle', 'x': 0.52, 'y': 0.90, 'z': 0.0, 'visibility': 0.95, 'presence': 0.95},
        ]
        frames.append({'frame_idx': i, 'timestamp_ms': i * 1000.0 / fps, 'is_detected': True, 'landmarks': landmarks, 'world_landmarks': []})
    return {'fps': fps, 'width': width, 'height': height, 'total_frames': frame_count,
            'detected_frames_count': frame_count, 'detection_rate': 1.0, 'frames': frames}


def _setup_workspace(tmp_path: Path):
    output_root = tmp_path / 'external'
    data_dir = output_root / 'rehab24_6'
    pose_dir = tmp_path / 'pose'
    model_file = tmp_path / 'model.task'
    model_file.write_bytes(b'dummy-model')

    video_rel = 'rehab24_6/videos/PM_901-Camera17-30fps.mp4'
    video_path = output_root / video_rel
    _make_dummy_video(video_path, frame_count=60)

    video_row = {'video_id': 'PM_901', 'subject_id': '99', 'camera': '17', 'split': 'train',
                 'path': video_rel, 'frame_count': 60}
    (data_dir / 'videos_manifest.jsonl').write_text(json.dumps(video_row) + '\n', encoding='utf8')

    ref_row = {'video_id': 'PM_901', 'subject_id': '99', 'camera': '17', 'split': 'train',
               'rep_id': 1, 'first_frame_source': 5, 'last_frame_source': 55,
               'cam17_orientation': 'front', 'extra_person': 0, 'mocap_erroneous': False, 'quality_flags': []}
    (data_dir / 'quality_review_manifest.jsonl').write_text(json.dumps(ref_row) + '\n', encoding='utf8')

    pose_dir.mkdir(parents=True, exist_ok=True)
    cache = {
        'provenance': {
            'dataset': 'REHAB24-6', 'video_id': 'PM_901', 'camera': '17', 'split': 'train',
            'video_sha256': module.sha256(video_path), 'model_sha256': module.sha256(model_file),
        },
        'pose': _make_pose(frame_count=60),
    }
    (pose_dir / 'PM_901_c17.json').write_text(json.dumps(cache), encoding='utf8')
    return output_root, data_dir, pose_dir, model_file


def test_generate_review_package_creates_sheet_and_refuses_overwrite(tmp_path):
    output_root, data_dir, pose_dir, model_file = _setup_workspace(tmp_path)
    out_dir = tmp_path / 'review_out'
    summary = module.generate_review_package(pose_dir, out_dir, data_dir=data_dir, output_root=output_root, model_path=model_file)

    assert summary['total_candidates'] == 1
    jsonl_path = out_dir / 'manual_review_train.jsonl'
    rows = [json.loads(line) for line in jsonl_path.read_text(encoding='utf8').splitlines()]
    assert len(rows) == 1
    row = rows[0]
    assert row['baseline_side'] == 'right'
    assert row['supplement_side'] == 'left'
    assert row['review_label'] is None
    assert row['source_context'][0]['cam17_orientation'] == 'front'
    assert (out_dir / row['sheet_path']).is_file()

    with pytest.raises(FileExistsError):
        module.generate_review_package(pose_dir, out_dir, data_dir=data_dir, output_root=output_root, model_path=model_file)


def test_generate_review_package_rejects_provenance_mismatch(tmp_path):
    output_root, data_dir, pose_dir, model_file = _setup_workspace(tmp_path)
    cache_path = pose_dir / 'PM_901_c17.json'
    cache = json.loads(cache_path.read_text(encoding='utf8'))
    cache['provenance']['video_sha256'] = 'deadbeef'
    cache_path.write_text(json.dumps(cache), encoding='utf8')

    with pytest.raises(ValueError, match='provenance mismatch'):
        module.generate_review_package(pose_dir, tmp_path / 'review_out', data_dir=data_dir, output_root=output_root, model_path=model_file)


def test_summarize_reviews_counts_labels_and_rejects_invalid(tmp_path):
    review_path = tmp_path / 'review.jsonl'
    rows = [
        {'candidate_id': 'c1', 'camera': '17', 'subject_id': '2', 'review_label': 'valid',
         'source_context': [{'cam17_orientation': 'front'}]},
        {'candidate_id': 'c2', 'camera': '18', 'subject_id': '2', 'review_label': 'duplicate',
         'source_context': [{'cam17_orientation': 'half-profile'}]},
        {'candidate_id': 'c3', 'camera': '17', 'subject_id': '4', 'review_label': None,
         'source_context': []},
    ]
    review_path.write_text('\n'.join(json.dumps(r) for r in rows) + '\n', encoding='utf8')
    summary = module.summarize_reviews(review_path)
    assert summary['total_candidates'] == 3
    assert summary['unreviewed'] == 1
    assert summary['label_counts'] == {'valid': 1, 'duplicate': 1, 'unreviewed': 1}
    assert summary['by_cam17_orientation']['front'] == {'valid': 1}

    bad_path = tmp_path / 'bad.jsonl'
    bad_path.write_text(json.dumps({'candidate_id': 'c4', 'camera': '17', 'subject_id': '2', 'review_label': 'bogus'}) + '\n', encoding='utf8')
    with pytest.raises(ValueError, match='Invalid review_label'):
        module.summarize_reviews(bad_path)
