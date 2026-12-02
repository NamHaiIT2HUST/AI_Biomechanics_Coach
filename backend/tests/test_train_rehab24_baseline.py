import importlib.util
import json
from pathlib import Path
import sys

import numpy as np
import pytest

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('train_rehab24_baseline', DATA_DIR / 'train_rehab24_baseline.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def _sample(subject_id: str, split: str, label: int, knee: float, trunk: float, dur: float):
    return {
        'sample_id': f'{subject_id}_{split}_{knee}',
        'video_id': f'PM_{subject_id}',
        'subject_id': subject_id,
        'camera': '17',
        'split': split,
        'label': label,
        'features': {
            'min_knee_angle': knee,
            'knee_rom': 170.0 - knee,
            'min_hip_angle': 80.0,
            'hip_rom': 90.0,
            'trunk_lean_at_bottom': trunk,
            'max_trunk_lean': trunk + 2.0,
            'eccentric_duration_s': dur * 0.5,
            'concentric_duration_s': dur * 0.5,
            'pause_duration_s': 0.1,
            'total_duration_s': dur,
            'eccentric_ratio': 0.5,
            'min_visibility_in_rep': 0.9,
        },
    }


def test_build_feature_matrix_excludes_non_model_fields():
    samples = [_sample('2', 'train', 1, 85.0, 20.0, 2.0)]
    x, y, groups = module.build_feature_matrix(samples)
    assert x.shape == (1, len(module.MODEL_FEATURES))
    assert 'min_visibility_in_rep' not in module.MODEL_FEATURES
    assert y.tolist() == [1]
    assert groups.tolist() == ['2']


def test_train_and_evaluate_camera_rejects_subject_leakage_and_saves_models(tmp_path):
    samples = []
    for sub in ('2', '3', '4'):
        for _ in range(4):
            samples.append(_sample(sub, 'train', 1, 82.0, 20.0, 2.0))
            samples.append(_sample(sub, 'train', 0, 125.0, 35.0, 1.3))
    for _ in range(3):
        samples.append(_sample('1', 'validation', 1, 85.0, 22.0, 2.1))
        samples.append(_sample('1', 'validation', 0, 128.0, 38.0, 1.2))

    feat_path = tmp_path / 'dev.json'
    feat_path.write_text(json.dumps({
        'camera': '17',
        'coverage_by_split': {},
        'samples': samples,
    }), encoding='utf8')

    out_dir = tmp_path / 'out'
    report = module.train_and_evaluate_camera(feat_path, out_dir)
    assert report['loso_train']['overall_oof']['logreg']['balanced_accuracy'] > 0.8
    assert (out_dir / 'logreg_cam17.joblib').is_file()
    assert (out_dir / 'random_forest_cam17.joblib').is_file()

    # Subject leakage between train and validation must be rejected.
    samples.append(_sample('2', 'validation', 1, 85.0, 20.0, 2.0))
    leak_path = tmp_path / 'leak.json'
    leak_path.write_text(json.dumps({'camera': '17', 'coverage_by_split': {}, 'samples': samples}), encoding='utf8')
    with pytest.raises(ValueError, match='Subject leakage'):
        module.train_and_evaluate_camera(leak_path, tmp_path / 'out2')
