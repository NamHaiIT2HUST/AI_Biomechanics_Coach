import numpy as np
import pytest
from app.core.partial_landmark_analysis import analyze_detected_spans


def make_data(angles, missing=()):
    frames = []
    for i, angle in enumerate(angles):
        r = np.radians(angle)
        hx, hy = 0.5 + 0.2 * np.sin(r), 0.5 + 0.2 * np.cos(r)
        joints = {'shoulder': (hx, hy - 0.2), 'hip': (hx, hy), 'knee': (.5, .5), 'ankle': (.5, .7)}
        lms = [dict(name='right_' + name, x=x, y=y, visibility=.9) for name, (x, y) in joints.items()]
        frames.append(dict(frame_idx=i, is_detected=i not in missing, landmarks=[] if i in missing else lms))
    return {'fps': 30, 'width': 1000, 'height': 1000, 'dominant_side': 'right', 'frames': frames}


def test_missing_pose_breaks_spans_preserves_global_frames():
    rep = np.r_[np.linspace(170, 80, 20, endpoint=False), np.linspace(80, 170, 21)]
    angles = np.r_[np.full(10, 170), rep, np.full(10, 170)]
    result = analyze_detected_spans(make_data(angles, missing=(2,)))
    assert result['status'] == 'partial'
    assert result['missing_frames'] == 1
    assert len(result['reps']) == 1
    assert result['reps'][0]['bottom_frame'] == 30
    assert result['reps'][0]['bottom_time_s'] == pytest.approx(1.0)


def test_gap_inside_rep_does_not_fabricate_a_complete_rep():
    rep = np.r_[np.linspace(170, 80, 20, endpoint=False), np.linspace(80, 170, 21)]
    angles = np.r_[np.full(10, 170), rep, np.full(10, 170)]
    result = analyze_detected_spans(make_data(angles, missing=(30,)))
    assert result['status'] == 'partial'
    assert result['reps'] == []
    assert 'not complete' in result['warning']


def test_no_detected_frames_reports_partial():
    result = analyze_detected_spans(make_data([170] * 20, missing=range(20)))
    assert result['status'] == 'partial'
    assert result['analyzed_frames'] == 0
    assert result['reps'] == []


def test_noncontinuous_frames_rejected():
    data = make_data([170] * 10)
    data['frames'][5]['frame_idx'] = 7
    with pytest.raises(ValueError, match='continuously'):
        analyze_detected_spans(data)
from app.core.landmark_analysis import analyze_landmarks


def test_no_missing_frames_matches_existing_strict_analyzer():
    rep = np.r_[np.linspace(170, 80, 20, endpoint=False), np.linspace(80, 170, 21)]
    data = make_data(np.r_[np.full(10, 170), rep, np.full(10, 170)])
    strict = analyze_landmarks(data)
    partial = analyze_detected_spans(data)
    assert partial['status'] == 'complete'
    assert partial['reps'] == strict['reps']


def test_missing_pose_near_rep_blocks_confident_evaluation():
    rep = np.r_[np.linspace(170, 80, 20, endpoint=False), np.linspace(80, 170, 21)]
    angles = np.r_[np.full(10, 170), rep, np.full(10, 170)]
    result = analyze_detected_spans(make_data(angles, missing=(7,)))
    assert len(result['reps']) == 1
    assert result['reps'][0]['missing_pose_near_rep'] is True
    assert result['reps'][0]['quality_status'] == 'needs_review'


@pytest.mark.parametrize('invalid', ['coincident', 'nan', 'bad_visibility'])
def test_invalid_geometry_splits_span_instead_of_fabricating_angles(invalid):
    rep = np.r_[np.linspace(170, 80, 20, endpoint=False), np.linspace(80, 170, 21)]
    data = make_data(np.r_[np.full(10, 170), rep, np.full(10, 170)])
    points = {p['name']: p for p in data['frames'][30]['landmarks']}
    if invalid == 'coincident':
        points['right_hip']['x'] = points['right_knee']['x']
        points['right_hip']['y'] = points['right_knee']['y']
    elif invalid == 'nan':
        points['right_knee']['x'] = float('nan')
    else:
        points['right_knee']['visibility'] = 2
    result = analyze_detected_spans(data)
    assert result['status'] == 'partial'
    assert result['missing_frames'] == 1
    assert result['reps'] == []


def test_low_visibility_count_is_reported_even_without_reps():
    data = make_data([170] * 20)
    data['frames'][4]['landmarks'][0]['visibility'] = .1
    result = analyze_detected_spans(data)
    assert result['reps'] == []
    assert result['low_visibility_frames'] == 1


def test_short_candidates_keep_global_frame_offsets_after_gap():
    fast = np.r_[np.linspace(170, 80, 8, endpoint=False), np.linspace(80, 170, 9)]
    data = make_data(np.r_[np.full(10, 170.), fast, np.full(10, 170.)], missing=(1,))
    result = analyze_detected_spans(data)
    assert result['reps'] == []
    assert len(result['short_motion_candidates']) == 1
    item = result['short_motion_candidates'][0]
    assert item['bottom_frame'] == 18
    assert item['bottom_time_s'] == pytest.approx(18 / 30)


def test_bilateral_supplement_adds_clean_nonoverlapping_rep_only_when_enabled_and_complete():
    frames = []
    for i in range(60):
        t = abs(i - 30) / 22.0
        left_knee_x = 0.50 if t >= 1.0 else 0.50 + 0.25 * (1.0 - t)
        landmarks = [
            {'name': 'left_shoulder', 'x': 0.50, 'y': 0.25, 'visibility': 0.85},
            {'name': 'right_shoulder', 'x': 0.52, 'y': 0.25, 'visibility': 0.95},
            {'name': 'left_hip', 'x': 0.50, 'y': 0.50, 'visibility': 0.85},
            {'name': 'right_hip', 'x': 0.52, 'y': 0.50, 'visibility': 0.95},
            {'name': 'left_knee', 'x': left_knee_x, 'y': 0.70, 'visibility': 0.85},
            {'name': 'right_knee', 'x': 0.52, 'y': 0.70, 'visibility': 0.95},
            {'name': 'left_ankle', 'x': 0.50, 'y': 0.90, 'visibility': 0.85},
            {'name': 'right_ankle', 'x': 0.52, 'y': 0.90, 'visibility': 0.95},
        ]
        frames.append({'frame_idx': i, 'is_detected': True, 'landmarks': landmarks})
    payload = {'fps': 30.0, 'width': 160, 'height': 120, 'frames': frames}

    baseline = analyze_detected_spans(payload, bilateral_supplement=False)
    assert baseline['dominant_side'] == 'right'
    assert baseline['reps'] == []
    assert baseline['supplemented_rep_count'] == 0

    augmented = analyze_detected_spans(payload, bilateral_supplement=True)
    assert augmented['supplemented_rep_count'] == 1
    assert len(augmented['reps']) == 1
    assert augmented['reps'][0]['supplemented'] is True
    assert augmented['reps'][0]['source_side'] == 'left'

    partial_frames = [dict(f) for f in frames]
    partial_frames[0] = {'frame_idx': 0, 'is_detected': False, 'landmarks': []}
    partial_augmented = analyze_detected_spans({'fps': 30.0, 'width': 160, 'height': 120, 'frames': partial_frames}, bilateral_supplement=True)
    assert partial_augmented['status'] == 'partial'
    assert partial_augmented['supplemented_rep_count'] == 0
