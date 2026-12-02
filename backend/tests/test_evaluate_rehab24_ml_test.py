import importlib.util
import json
from pathlib import Path
import sys

import joblib
import pytest
from sklearn.dummy import DummyClassifier
from sklearn.pipeline import Pipeline

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('evaluate_rehab24_ml_test', DATA_DIR / 'evaluate_rehab24_ml_test.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def _sample(label: int, knee: float, trunk: float):
    return {
        'sample_id': f'PM_999_c17_{label}_{knee}',
        'subject_id': '9',
        'split': 'test',
        'label': label,
        'features': {
            'min_knee_angle': knee,
            'knee_rom': 170.0 - knee,
            'min_hip_angle': 80.0,
            'hip_rom': 90.0,
            'trunk_lean_at_bottom': trunk,
            'max_trunk_lean': trunk + 2.0,
            'eccentric_duration_s': 1.0,
            'concentric_duration_s': 1.0,
            'pause_duration_s': 0.1,
            'total_duration_s': 2.1,
            'eccentric_ratio': 0.5,
        },
    }


def test_evaluate_camera_test_and_refuse_overwrite(tmp_path):
    feat_path = tmp_path / 'features_cam17_test.json'
    samples = [_sample(1, 85.0, 20.0), _sample(1, 88.0, 22.0), _sample(0, 120.0, 35.0)]
    feat_path.write_text(json.dumps({'camera': '17', 'coverage_by_split': {'test': {'matched_reps': 3}}, 'samples': samples}), encoding='utf8')

    pipe = Pipeline([('clf', DummyClassifier(strategy='constant', constant=1))])
    pipe.fit([[0.0] * len(module.MODEL_FEATURES)], [1])
    model_path = tmp_path / 'logreg_cam17.joblib'
    joblib.dump({'pipeline': pipe, 'feature_names': list(module.MODEL_FEATURES), 'camera': '17'}, model_path)

    res = module.evaluate_camera_test(feat_path, model_path, train_majority_label=1)
    assert res['camera'] == '17'
    assert res['meets_pre_registered_criteria'] is False
    assert res['metrics']['logreg']['per_class']['0']['recall'] == 0.0

    bad_model = tmp_path / 'logreg_cam18.joblib'
    joblib.dump({'pipeline': pipe, 'feature_names': list(module.MODEL_FEATURES), 'camera': '18'}, bad_model)
    with pytest.raises(ValueError, match='Model artifact mismatch'):
        module.evaluate_camera_test(feat_path, bad_model, train_majority_label=1)
