import importlib.util
import json
from pathlib import Path

import pytest

path = Path(__file__).resolve().parents[2] / 'ai' / 'data' / 'extract_video_features.py'
spec = importlib.util.spec_from_file_location('extract_video_features', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def row(subject='s1', split='train', view='side', name='one.mp4'):
    return {'dataset': 'multiview', 'subject': subject, 'split': split, 'view': view,
            'video_label': 'good', 'label_scope': 'video', 'path': name,
            'frames': 3, 'fps': 30, 'width': 100, 'height': 200}


def rep(knee=90, quality='no_low_visibility_detected'):
    return {'min_knee_angle': knee, 'trunk_lean_at_bottom': 20, 'eccentric_duration_s': 1,
            'concentric_duration_s': 1.5, 'total_duration_s': 2.5, 'quality_status': quality}


def test_features_use_usable_reps_and_exclude_metadata():
    analysis = {'status': 'complete', 'reps': [rep(80), rep(100), rep(150, 'needs_review')]}
    features, reason = module.extract_features(analysis)
    assert reason is None
    assert set(features) == set(module.FEATURE_NAMES)
    assert features['min_knee_angle_mean'] == 90
    assert features['min_knee_angle_std'] == 10
    assert not {'subject', 'video_id', 'label', 'split'} & set(features)


def test_partial_and_no_usable_reps_are_excluded():
    assert module.extract_features({'status': 'partial', 'reps': [rep()]}) == (None, 'partial_coverage')
    assert module.extract_features({'status': 'complete', 'reps': [rep(90, 'needs_review')]}) == (None, 'no_usable_reps')
    assert module.extract_features({'status': 'complete', 'reps': [rep(float('nan'))]}) == (None, 'missing_rep_measurements')


def test_test_split_is_never_selected_and_subject_leakage_rejected():
    rows = [row(), row(subject='s2', split='test', name='held_out.mp4')]
    assert [x[0] for x in module.select_rows(rows, 'train')] == ['one']
    with pytest.raises(ValueError, match='Only train'):
        module.select_rows(rows, 'test')
    rows.append(row(subject='s1', split='test', name='leak.mp4'))
    with pytest.raises(ValueError, match='multiple splits'):
        module.select_rows(rows, 'train')


def test_missing_or_mismatched_cache_not_turned_into_zero_features(tmp_path):
    rows = [row(), row(subject='s2', name='two.mp4')]
    (tmp_path / 'one_pose.json').write_text(json.dumps({'frames': [1, 2, 3], 'total_frames': 3,
        'fps': 25, 'width': 100, 'height': 200}), encoding='utf8')
    result = module.build(rows, tmp_path, 'train', {})
    assert result['status_counts'] == {'invalid_pose_cache': 1, 'missing_pose_cache': 1}
    assert all(item['features'] is None for item in result['rows'])
