"""Train and evaluate interpretable per-rep ML baselines on REHAB24-6 (LOSO + validation).

Evaluates Camera 17 and Camera 18 separately, fits preprocessing strictly inside
each training fold, reports full per-class/confusion/subject metrics, and never
touches test data unless run via the separate final-test evaluator.
"""
import argparse
import json
from pathlib import Path
import sys
import warnings

import joblib
import numpy as np
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
SEED = 20261202

# Use pure kinematic and tempo features; exclude recording-quality/ID fields from X.
MODEL_FEATURES = (
    'min_knee_angle',
    'knee_rom',
    'min_hip_angle',
    'hip_rom',
    'trunk_lean_at_bottom',
    'max_trunk_lean',
    'eccentric_duration_s',
    'concentric_duration_s',
    'pause_duration_s',
    'total_duration_s',
    'eccentric_ratio',
)


def build_feature_matrix(samples: list[dict], feature_names: tuple[str, ...] = MODEL_FEATURES) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Extract numeric X, y, and subject groups from feature samples."""
    if not samples:
        raise ValueError('Samples list must not be empty')
    x_rows = []
    y_vals = []
    groups = []
    for sample in samples:
        feat = sample['features']
        row = [np.nan if feat[name] is None else float(feat[name]) for name in feature_names]
        x_rows.append(row)
        y_vals.append(int(sample['label']))
        groups.append(str(sample['subject_id']))
    return np.asarray(x_rows, dtype=float), np.asarray(y_vals, dtype=int), np.asarray(groups)


def predict_rule_baseline(samples: list[dict]) -> np.ndarray:
    """Apply configured squat.json thresholds (knee<=100, trunk<=45) as an interpretable baseline."""
    preds = []
    for sample in samples:
        feat = sample['features']
        knee = feat.get('min_knee_angle')
        trunk = feat.get('trunk_lean_at_bottom')
        fault = (knee is not None and knee > 100.0) or (trunk is not None and trunk > 45.0)
        preds.append(0 if fault else 1)
    return np.asarray(preds, dtype=int)


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    """Compute balanced accuracy, macro F1, per-class metrics, and 2x2 confusion matrix."""
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        bal_acc = float(balanced_accuracy_score(y_true, y_pred))
        macro_f1 = float(f1_score(y_true, y_pred, labels=[0, 1], average='macro', zero_division=0))
        acc = float(accuracy_score(y_true, y_pred))
        prec, rec, f1, sup = precision_recall_fscore_support(y_true, y_pred, labels=[0, 1], zero_division=0)
        cm = confusion_matrix(y_true, y_pred, labels=[0, 1])

    return {
        'n_samples': int(len(y_true)),
        'class_counts': {'0': int(np.sum(y_true == 0)), '1': int(np.sum(y_true == 1))},
        'accuracy': acc,
        'balanced_accuracy': bal_acc,
        'macro_f1': macro_f1,
        'per_class': {
            '0': {'precision': float(prec[0]), 'recall': float(rec[0]), 'f1': float(f1[0]), 'support': int(sup[0])},
            '1': {'precision': float(prec[1]), 'recall': float(rec[1]), 'f1': float(f1[1]), 'support': int(sup[1])},
        },
        'confusion_matrix_labels_0_1': cm.tolist(),
    }


def make_model_pipelines() -> dict[str, Pipeline]:
    """Construct interpretable baseline ML pipelines with in-fold imputation/scaling."""
    return {
        'majority': Pipeline([
            ('imputer', SimpleImputer(strategy='median')),
            ('clf', DummyClassifier(strategy='most_frequent')),
        ]),
        'logreg': Pipeline([
            ('imputer', SimpleImputer(strategy='median')),
            ('scaler', StandardScaler()),
            ('clf', LogisticRegression(class_weight='balanced', C=1.0, max_iter=1000, random_state=SEED)),
        ]),
        'random_forest': Pipeline([
            ('imputer', SimpleImputer(strategy='median')),
            ('clf', RandomForestClassifier(
                n_estimators=200, max_depth=3, min_samples_leaf=3,
                class_weight='balanced', random_state=SEED,
            )),
        ]),
    }


def evaluate_loso(samples: list[dict], feature_names: tuple[str, ...] = MODEL_FEATURES) -> dict:
    """Run Leave-One-Subject-Out CV on train samples without data leakage."""
    x, y, groups = build_feature_matrix(samples, feature_names)
    unique_subjects = sorted(set(groups.tolist()))
    if len(unique_subjects) < 2:
        raise ValueError('LOSO requires at least 2 distinct subjects')

    logo = LeaveOneGroupOut()
    pipelines = make_model_pipelines()
    oof_preds = {name: np.zeros_like(y) for name in pipelines}
    oof_preds['rule'] = predict_rule_baseline(samples)

    for train_idx, val_idx in logo.split(x, y, groups):
        for name, pipe in pipelines.items():
            fresh = make_model_pipelines()[name]
            fresh.fit(x[train_idx], y[train_idx])
            oof_preds[name][val_idx] = fresh.predict(x[val_idx])

    overall = {name: compute_metrics(y, preds) for name, preds in oof_preds.items()}
    per_subject = {}
    for sub in unique_subjects:
        mask = groups == sub
        per_subject[sub] = {
            name: compute_metrics(y[mask], preds[mask]) for name, preds in oof_preds.items()
        }
    return {'subjects': unique_subjects, 'overall_oof': overall, 'per_subject': per_subject}


def train_and_evaluate_camera(features_json: Path, output_dir: Path, *, allow_existing: bool = False) -> dict:
    """Run LOSO on train, fit on full train, evaluate on validation, and save artifacts."""
    payload = json.loads(features_json.read_text(encoding='utf8'))
    camera = payload['camera']
    samples = payload['samples']
    train_samples = [s for s in samples if s['split'] == 'train']
    val_samples = [s for s in samples if s['split'] == 'validation']
    if not train_samples or not val_samples:
        raise ValueError(f'Both train and validation samples are required in {features_json}')

    # Verify zero subject overlap between train and validation.
    train_subs = {s['subject_id'] for s in train_samples}
    val_subs = {s['subject_id'] for s in val_samples}
    if train_subs & val_subs:
        raise ValueError(f'Subject leakage between train and validation: {train_subs & val_subs}')

    loso_report = evaluate_loso(train_samples)

    x_train, y_train, _ = build_feature_matrix(train_samples)
    x_val, y_val, _ = build_feature_matrix(val_samples)

    fitted = make_model_pipelines()
    val_metrics = {'rule': compute_metrics(y_val, predict_rule_baseline(val_samples))}
    explanations = {}

    output_dir.mkdir(parents=True, exist_ok=True)
    for name, pipe in fitted.items():
        pipe.fit(x_train, y_train)
        val_preds = pipe.predict(x_val)
        val_metrics[name] = compute_metrics(y_val, val_preds)

        if name in ('logreg', 'random_forest'):
            model_file = output_dir / f'{name}_cam{camera}.joblib'
            if model_file.exists() and not allow_existing:
                raise FileExistsError(f'Refusing to overwrite {model_file}')
            joblib.dump({'pipeline': pipe, 'feature_names': list(MODEL_FEATURES), 'camera': camera, 'seed': SEED}, model_file)

        if name == 'logreg':
            coefs = pipe.named_steps['clf'].coef_[0]
            explanations['logreg_coefficients'] = {
                fname: float(coef) for fname, coef in sorted(zip(MODEL_FEATURES, coefs), key=lambda kv: abs(kv[1]), reverse=True)
            }
        elif name == 'random_forest':
            imps = pipe.named_steps['clf'].feature_importances_
            explanations['random_forest_importances'] = {
                fname: float(imp) for fname, imp in sorted(zip(MODEL_FEATURES, imps), key=lambda kv: kv[1], reverse=True)
            }

    return {
        'camera': camera,
        'feature_names': list(MODEL_FEATURES),
        'coverage_by_split': payload['coverage_by_split'],
        'train_subjects': sorted(train_subs),
        'validation_subjects': sorted(val_subs),
        'loso_train': loso_report,
        'validation': val_metrics,
        'explanations': explanations,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cam17', type=Path, default=ROOT / 'data/outputs/rehab24_ml/features_cam17_dev.json')
    parser.add_argument('--cam18', type=Path, default=ROOT / 'data/outputs/rehab24_ml/features_cam18_dev.json')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'data/outputs/rehab24_ml')
    parser.add_argument('--report', type=Path, default=ROOT / 'data/outputs/rehab24_ml/dev_baseline_results.json')
    args = parser.parse_args()

    if args.report.exists():
        raise FileExistsError(f'Refusing to overwrite {args.report}')

    report = {
        'seed': SEED,
        'feature_names': list(MODEL_FEATURES),
        'cameras': {
            '17': train_and_evaluate_camera(args.cam17, args.output_dir),
            '18': train_and_evaluate_camera(args.cam18, args.output_dir),
        },
        'limitations': [
            'Train has 7 subjects and validation has 1 subject; small subject count limits generalization.',
            'correctness_source is a source-level binary label, not a clinical fault diagnosis.',
            'Camera 17 and camera 18 are evaluated separately.',
        ],
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    with args.report.open('x', encoding='utf8') as out:
        json.dump(report, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')

    summary = {
        cam: {
            'loso_balanced_accuracy': {m: round(res['loso_train']['overall_oof'][m]['balanced_accuracy'], 4)
                                       for m in ('majority', 'rule', 'logreg', 'random_forest')},
            'loso_macro_f1': {m: round(res['loso_train']['overall_oof'][m]['macro_f1'], 4)
                              for m in ('majority', 'rule', 'logreg', 'random_forest')},
            'val_balanced_accuracy': {m: round(res['validation'][m]['balanced_accuracy'], 4)
                                      for m in ('majority', 'rule', 'logreg', 'random_forest')},
            'val_macro_f1': {m: round(res['validation'][m]['macro_f1'], 4)
                             for m in ('majority', 'rule', 'logreg', 'random_forest')},
        }
        for cam, res in report['cameras'].items()
    }
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
