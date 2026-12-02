"""One-time final ML evaluation on the held-out REHAB24-6 test split.

Requires --confirm-final-test, evaluates frozen train-fitted Logistic Regression
models against Majority and Rule baselines per camera, and refuses to overwrite.
"""
import argparse
import json
from pathlib import Path
import sys

import joblib
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'ai/data'))

from extract_rehab24_rep_features import extract_camera_rep_features
from train_rehab24_baseline import (
    MODEL_FEATURES,
    build_feature_matrix,
    compute_metrics,
    predict_rule_baseline,
)


def evaluate_camera_test(
    features_json: Path,
    model_path: Path,
    train_majority_label: int,
) -> dict:
    """Evaluate frozen model vs majority and rule baselines on held-out test samples."""
    payload = json.loads(features_json.read_text(encoding='utf8'))
    camera = payload['camera']
    test_samples = [s for s in payload['samples'] if s['split'] == 'test']
    if not test_samples:
        raise ValueError(f'No test samples in {features_json}')

    artifact = joblib.load(model_path)
    if artifact.get('camera') != camera or tuple(artifact.get('feature_names', [])) != MODEL_FEATURES:
        raise ValueError(f'Model artifact mismatch for camera {camera}')

    x_test, y_test, _ = build_feature_matrix(test_samples)
    pipe = artifact['pipeline']

    maj_preds = np.full_like(y_test, fill_value=int(train_majority_label))
    rule_preds = predict_rule_baseline(test_samples)
    ml_preds = pipe.predict(x_test)

    metrics = {
        'majority': compute_metrics(y_test, maj_preds),
        'rule': compute_metrics(y_test, rule_preds),
        'logreg': compute_metrics(y_test, ml_preds),
    }
    best_base_bal = max(metrics['majority']['balanced_accuracy'], metrics['rule']['balanced_accuracy'])
    best_base_f1 = max(metrics['majority']['macro_f1'], metrics['rule']['macro_f1'])
    passed = (
        metrics['logreg']['balanced_accuracy'] > best_base_bal
        and metrics['logreg']['macro_f1'] > best_base_f1
        and metrics['logreg']['per_class']['0']['recall'] > 0.0
    )
    return {
        'camera': camera,
        'subjects': sorted({s['subject_id'] for s in test_samples}),
        'coverage': payload['coverage_by_split'].get('test', {}),
        'metrics': metrics,
        'meets_pre_registered_criteria': bool(passed),
    }


def run_final_ml_test(
    *,
    pose_dir: Path,
    ml_dir: Path,
    output_path: Path,
) -> dict:
    """Extract test features if absent and evaluate frozen train-fitted models once."""
    if output_path.exists():
        raise FileExistsError(f'Refusing to overwrite {output_path}')

    dev_report = json.loads((ml_dir / 'dev_baseline_results.json').read_text(encoding='utf8'))
    camera_results = {}

    for cam in ('17', '18'):
        feat_path = ml_dir / f'features_cam{cam}_test.json'
        if not feat_path.exists():
            extract_camera_rep_features(
                camera=cam,
                splits=('test',),
                pose_dir=pose_dir,
                output_path=feat_path,
            )
        train_counts = dev_report['cameras'][cam]['loso_train']['overall_oof']['majority']['class_counts']
        majority_label = 1 if int(train_counts.get('1', 0)) >= int(train_counts.get('0', 0)) else 0
        model_path = ml_dir / f'logreg_cam{cam}.joblib'
        camera_results[cam] = evaluate_camera_test(feat_path, model_path, majority_label)

    report = {
        'split': 'test',
        'selected_model': 'logreg',
        'cameras': camera_results,
        'limitations': [
            'Held-out test split has 1 subject (PM_118) observed by 2 cameras; cameras are not independent reps.',
            'correctness_source is a source-level binary label from a rehab dataset, not a clinical gym diagnosis.',
        ],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open('x', encoding='utf8') as out:
        json.dump(report, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--confirm-final-test', action='store_true',
                        help='Required acknowledgment to run one-time held-out ML test evaluation')
    parser.add_argument('--pose-dir', type=Path, default=ROOT / 'data/outputs/rehab24_pose')
    parser.add_argument('--ml-dir', type=Path, default=ROOT / 'data/outputs/rehab24_ml')
    parser.add_argument('--output', type=Path, default=ROOT / 'data/outputs/rehab24_ml/test_final_ml_evaluation.json')
    args = parser.parse_args()

    if not args.confirm_final_test:
        parser.error('Pass --confirm-final-test to run the one-time held-out ML test evaluation.')

    report = run_final_ml_test(pose_dir=args.pose_dir, ml_dir=args.ml_dir, output_path=args.output)
    summary = {
        cam: {
            'meets_criteria': res['meets_pre_registered_criteria'],
            'balanced_accuracy': {m: round(res['metrics'][m]['balanced_accuracy'], 4) for m in ('majority', 'rule', 'logreg')},
            'macro_f1': {m: round(res['metrics'][m]['macro_f1'], 4) for m in ('majority', 'rule', 'logreg')},
        }
        for cam, res in report['cameras'].items()
    }
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
