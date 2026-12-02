import cv2
import numpy as np

from app.core.evidence import render_rep_bottom_snapshots


def _make_video(path, frame_count=10, width=320, height=240):
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*'mp4v'), 30.0, (width, height))
    for i in range(frame_count):
        writer.write(np.full((height, width, 3), (i * 20) % 255, dtype=np.uint8))
    writer.release()


def test_render_rep_bottom_snapshots_creates_jpeg_for_valid_rep(tmp_path):
    video = tmp_path / 'sample.mp4'
    _make_video(video)
    landmarks = [
        {'id': 12, 'name': 'right_shoulder', 'x': 0.5, 'y': 0.25, 'visibility': 0.95},
        {'id': 24, 'name': 'right_hip', 'x': 0.5, 'y': 0.50, 'visibility': 0.95},
        {'id': 26, 'name': 'right_knee', 'x': 0.65, 'y': 0.70, 'visibility': 0.95},
        {'id': 28, 'name': 'right_ankle', 'x': 0.5, 'y': 0.90, 'visibility': 0.95},
    ]
    pose = {'frames': [{'frame_idx': i, 'landmarks': landmarks} for i in range(10)]}
    reps = [{
        'rep_id': 1,
        'bottom_frame': 5,
        'min_knee_angle': 88.4,
        'trunk_lean_at_bottom': 22.1,
        'quality_status': 'no_low_visibility_detected',
        'source_side': 'right',
        'supplemented': False,
    }]

    out_dir = tmp_path / 'evidence'
    created = render_rep_bottom_snapshots(video, pose, reps, out_dir, default_side='right')
    assert created == {1: 'rep_01.jpg'}
    img_path = out_dir / 'rep_01.jpg'
    assert img_path.is_file()
    loaded = cv2.imread(str(img_path))
    assert loaded is not None and loaded.shape == (240, 320, 3)


def test_render_rep_bottom_snapshots_handles_empty_reps(tmp_path):
    video = tmp_path / 'empty.mp4'
    _make_video(video, frame_count=3)
    assert render_rep_bottom_snapshots(video, {'frames': []}, [], tmp_path / 'out', default_side='left') == {}


def test_render_rep_bottom_snapshots_ignores_non_finite_landmarks(tmp_path):
    video = tmp_path / 'nan.mp4'
    _make_video(video, frame_count=5)
    pose = {'frames': [{'frame_idx': i, 'landmarks': [
        {'id': 12, 'x': float('nan'), 'y': 0.25, 'visibility': 0.95},
        {'id': 24, 'x': 0.5, 'y': float('inf'), 'visibility': 0.95},
    ]} for i in range(5)]}
    reps = [{'rep_id': 1, 'bottom_frame': 2, 'min_knee_angle': None, 'trunk_lean_at_bottom': None, 'quality_status': 'needs_review'}]
    created = render_rep_bottom_snapshots(video, pose, reps, tmp_path / 'out', default_side='right')
    assert created == {1: 'rep_01.jpg'}
