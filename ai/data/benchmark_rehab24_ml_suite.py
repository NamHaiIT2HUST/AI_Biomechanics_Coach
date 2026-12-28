"""Multi-Model Squat Quality Benchmark, Temporal Ablation & Permutation Importance on REHAB24-6.

Compares 6 methods on subject-disjoint LOSO-CV (7 train subjects) + Validation (1 subject):
1. Majority baseline
2. Rule-based thresholds (knee <= 100 deg, trunk <= 45 deg)
3. Logistic Regression (L2, balanced class weights)
4. Random Forest (depth-constrained ensemble, balanced class weights)
5. XGBoost (Gradient Boosted Trees with in-fold class-imbalance weighting)
6. Multi-Layer Perceptron (MLP 2-hidden-layer neural network with L2 regularization)

Also runs:
- Feature Representation Ablation: Static-11 vs Temporal-12 vs Combined-23
- Explainability: Permutation Feature Importance (Macro F1 drop) & Biomechanical Family Attribution

Strictly operates on development splits ('train' + 'validation') — never touches 'test'.
"""
from __future__ import annotations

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
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.utils.class_weight import compute_sample_weight
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai" / "data"))

from extract_rehab24_temporal_features import ALL_MODEL_FEATURES, STATIC_FEATURES, TEMPORAL_FEATURES
from train_rehab24_baseline import build_feature_matrix, compute_metrics, predict_rule_baseline

SEED = 20261228

FEATURE_FAMILIES: dict[str, tuple[str, ...]] = {
    "Depth_and_Hip_ROM": ("min_knee_angle", "knee_rom", "min_hip_angle", "hip_rom"),
    "Trunk_and_Shin_Alignment": ("trunk_lean_at_bottom", "max_trunk_lean", "shin_angle_at_bottom", "trunk_shin_diff"),
    "Tempo_and_Angular_Velocity": (
        "eccentric_duration_s",
        "concentric_duration_s",
        "pause_duration_s",
        "total_duration_s",
        "eccentric_ratio",
        "peak_eccentric_vel",
        "peak_concentric_vel",
        "concentric_eccentric_vel_ratio",
        "smoothness_score",
    ),
    "Phase_Normalized_Trajectory": (
        "knee_phase_25",
        "knee_phase_50",
        "knee_phase_75",
        "trunk_phase_25",
        "trunk_phase_50",
        "trunk_phase_75",
    ),
}


def make_suite_pipelines() -> dict[str, Pipeline]:
    """Build all 5 trainable ML pipelines with leak-free in-fold imputation & scaling."""
    return {
        "majority": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("clf", DummyClassifier(strategy="most_frequent")),
        ]),
        "logreg": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(class_weight="balanced", C=0.8, max_iter=1000, random_state=SEED)),
        ]),
        "random_forest": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("clf", RandomForestClassifier(
                n_estimators=120,
                max_depth=4,
                min_samples_leaf=2,
                class_weight="balanced",
                random_state=SEED,
                n_jobs=1,
            )),
        ]),
        "xgboost": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("clf", XGBClassifier(
                n_estimators=80,
                max_depth=3,
                min_child_weight=0.5,
                learning_rate=0.08,
                subsample=0.9,
                colsample_bytree=0.85,
                reg_lambda=1.0,
                eval_metric="logloss",
                random_state=SEED,
                n_jobs=1,
                verbosity=0,
            )),
        ]),
        "mlp": Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("clf", MLPClassifier(
                hidden_layer_sizes=(24, 12),
                activation="relu",
                alpha=0.5,
                max_iter=300,
                tol=1e-3,
                random_state=SEED,
            )),
        ]),
    }


def _fit_pipeline_balanced(name: str, pipe: Pipeline, x_tr: np.ndarray, y_tr: np.ndarray) -> Pipeline:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        if name in ("xgboost", "mlp"):
            sw = compute_sample_weight("balanced", y_tr)
            try:
                pipe.fit(x_tr, y_tr, clf__sample_weight=sw)
                return pipe
            except TypeError:
                pass
        pipe.fit(x_tr, y_tr)
    return pipe


def evaluate_loso_suite(samples: list[dict], feature_names: tuple[str, ...]) -> dict:
    """Run Leave-One-Subject-Out CV across all 6 methods without subject leakage."""
    x, y, groups = build_feature_matrix(samples, feature_names)
    unique_subjects = sorted(set(groups.tolist()))
    if len(unique_subjects) < 2:
        raise ValueError("LOSO requires at least 2 distinct subjects")

    logo = LeaveOneGroupOut()
    model_names = ("majority", "logreg", "random_forest", "xgboost", "mlp")
    oof_preds = {m: np.zeros_like(y) for m in model_names}
    if "min_knee_angle" in feature_names and "trunk_lean_at_bottom" in feature_names:
        oof_preds["rule"] = predict_rule_baseline(samples)

    for train_idx, val_idx in logo.split(x, y, groups):
        x_tr, y_tr = x[train_idx], y[train_idx]
        x_va = x[val_idx]
        fold_pipes = make_suite_pipelines()
        for name in model_names:
            fitted = _fit_pipeline_balanced(name, fold_pipes[name], x_tr, y_tr)
            oof_preds[name][val_idx] = fitted.predict(x_va)

    ordered = ["majority"] + (["rule"] if "rule" in oof_preds else []) + ["logreg", "random_forest", "xgboost", "mlp"]
    overall = {name: compute_metrics(y, oof_preds[name]) for name in ordered}
    per_subject = {}
    for sub in unique_subjects:
        mask = groups == sub
        per_subject[sub] = {name: compute_metrics(y[mask], oof_preds[name][mask]) for name in ordered}
    return {"subjects": unique_subjects, "overall_oof": overall, "per_subject": per_subject}


def compute_explainability(
    fitted_models: dict[str, Pipeline],
    x_eval: np.ndarray,
    y_eval: np.ndarray,
    feature_names: tuple[str, ...],
    *,
    n_repeats: int = 10,
) -> dict:
    """Compute Permutation Feature Importance (Macro F1 drop) and biomechanical family attribution."""
    out: dict[str, dict] = {}
    for model_key in ("logreg", "random_forest", "xgboost"):
        if model_key not in fitted_models:
            continue
        pipe = fitted_models[model_key]
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            perm = permutation_importance(
                pipe,
                x_eval,
                y_eval,
                scoring="f1_macro",
                n_repeats=n_repeats,
                random_state=SEED,
                n_jobs=1,
            )
        ranked = sorted(
            (
                {
                    "feature": fname,
                    "mean_f1_drop": round(float(perm.importances_mean[idx]), 4),
                    "std_f1_drop": round(float(perm.importances_std[idx]), 4),
                }
                for idx, fname in enumerate(feature_names)
            ),
            key=lambda item: item["mean_f1_drop"],
            reverse=True,
        )
        by_feat = {item["feature"]: max(0.0, item["mean_f1_drop"]) for item in ranked}
        family_totals = {}
        for fam, f_list in FEATURE_FAMILIES.items():
            family_totals[fam] = round(sum(by_feat.get(f, 0.0) for f in f_list), 4)
        out[model_key] = {
            "top_features": ranked[:10],
            "family_attribution_positive_f1_drop": family_totals,
        }
    return out


def run_camera_suite(features_json: Path, output_dir: Path, *, overwrite: bool = False) -> dict:
    """Run 6-model LOSO-CV, Validation, Feature Ablation, and Explainability for one camera."""
    payload = json.loads(features_json.read_text(encoding="utf8"))
    camera = str(payload["camera"])
    samples = payload["samples"]
    if any(s.get("split") == "test" for s in samples):
        raise ValueError("Held-out test split is forbidden in development ML benchmark suite")

    train_samples = [s for s in samples if s["split"] == "train"]
    val_samples = [s for s in samples if s["split"] == "validation"]
    if not train_samples or not val_samples:
        raise ValueError(f"Both train and validation samples are required in {features_json}")

    train_subs = {str(s["subject_id"]) for s in train_samples}
    val_subs = {str(s["subject_id"]) for s in val_samples}
    if train_subs & val_subs:
        raise ValueError(f"Subject leakage detected between train and validation: {train_subs & val_subs}")

    # 1) Main 23-feature LOSO-CV on train
    loso_combined = evaluate_loso_suite(train_samples, ALL_MODEL_FEATURES)

    # 2) Ablation Study on LOSO-CV: Static-11 vs Temporal-12 vs Combined-23
    loso_static = evaluate_loso_suite(train_samples, STATIC_FEATURES)
    loso_temporal = evaluate_loso_suite(train_samples, TEMPORAL_FEATURES)

    ablation = {}
    for model_name in ("logreg", "random_forest", "xgboost", "mlp"):
        ablation[model_name] = {
            "static_11": {
                "balanced_accuracy": round(loso_static["overall_oof"][model_name]["balanced_accuracy"], 4),
                "macro_f1": round(loso_static["overall_oof"][model_name]["macro_f1"], 4),
            },
            "temporal_12": {
                "balanced_accuracy": round(loso_temporal["overall_oof"][model_name]["balanced_accuracy"], 4),
                "macro_f1": round(loso_temporal["overall_oof"][model_name]["macro_f1"], 4),
            },
            "combined_23": {
                "balanced_accuracy": round(loso_combined["overall_oof"][model_name]["balanced_accuracy"], 4),
                "macro_f1": round(loso_combined["overall_oof"][model_name]["macro_f1"], 4),
            },
        }

    # 3) Fit all models on full train (23 features) and evaluate on held-out validation subject
    x_train, y_train, _ = build_feature_matrix(train_samples, ALL_MODEL_FEATURES)
    x_val, y_val, _ = build_feature_matrix(val_samples, ALL_MODEL_FEATURES)

    pipes = make_suite_pipelines()
    fitted_pipes: dict[str, Pipeline] = {}
    val_metrics: dict[str, dict] = {
        "rule": compute_metrics(y_val, predict_rule_baseline(val_samples)),
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    for name, pipe in pipes.items():
        fitted = _fit_pipeline_balanced(name, pipe, x_train, y_train)
        fitted_pipes[name] = fitted
        val_metrics[name] = compute_metrics(y_val, fitted.predict(x_val))
        if name in ("logreg", "random_forest", "xgboost", "mlp"):
            m_path = output_dir / f"{name}_23feat_cam{camera}.joblib"
            if m_path.exists() and not overwrite:
                raise FileExistsError(f"Refusing to overwrite {m_path} (pass --overwrite if intentional)")
            joblib.dump(
                {"pipeline": fitted, "feature_names": list(ALL_MODEL_FEATURES), "camera": camera, "seed": SEED},
                m_path,
            )

    # 4) Permutation Feature Importance on train & validation combined dev evaluation (using validation + train OOF proxy)
    explain_train = compute_explainability(fitted_pipes, x_train, y_train, ALL_MODEL_FEATURES)
    explain_val = compute_explainability(fitted_pipes, x_val, y_val, ALL_MODEL_FEATURES)

    return {
        "camera": camera,
        "n_train_samples": len(train_samples),
        "n_validation_samples": len(val_samples),
        "train_subjects": sorted(train_subs),
        "validation_subjects": sorted(val_subs),
        "feature_sets": {
            "static_11": list(STATIC_FEATURES),
            "temporal_12": list(TEMPORAL_FEATURES),
            "combined_23": list(ALL_MODEL_FEATURES),
        },
        "loso_train_combined_23": loso_combined,
        "ablation_loso_train": ablation,
        "validation_combined_23": val_metrics,
        "explainability": {
            "train_permutation_importance": explain_train,
            "validation_permutation_importance": explain_val,
        },
    }


def _print_console_table(report: dict) -> None:
    models = ("majority", "rule", "logreg", "random_forest", "xgboost", "mlp")
    for cam, res in report["cameras"].items():
        print(f"\n==================== CAMERA {cam} (23 FEATURES: STATIC + TEMPORAL) ====================")
        print(f"Train: {res['n_train_samples']} reps ({len(res['train_subjects'])} subjects) | Validation: {res['n_validation_samples']} reps ({len(res['validation_subjects'])} subject)")
        print(f"{'Model':<15} | {'LOSO BalAcc':>11} | {'LOSO MacroF1':>12} | {'Val BalAcc':>10} | {'Val MacroF1':>11}")
        print("-" * 70)
        for m in models:
            l_ba = res["loso_train_combined_23"]["overall_oof"][m]["balanced_accuracy"]
            l_f1 = res["loso_train_combined_23"]["overall_oof"][m]["macro_f1"]
            v_ba = res["validation_combined_23"][m]["balanced_accuracy"]
            v_f1 = res["validation_combined_23"][m]["macro_f1"]
            print(f"{m:<15} | {l_ba:>11.4f} | {l_f1:>12.4f} | {v_ba:>10.4f} | {v_f1:>11.4f}")

        print("\n--- Ablation (LOSO Macro F1: Static-11 vs Temporal-12 vs Combined-23) ---")
        for m, ab in res["ablation_loso_train"].items():
            print(
                f"  {m:<14}: Static={ab['static_11']['macro_f1']:.4f} | "
                f"Temporal={ab['temporal_12']['macro_f1']:.4f} | "
                f"Combined={ab['combined_23']['macro_f1']:.4f}"
            )
        top_rf = res["explainability"]["validation_permutation_importance"]["random_forest"]["top_features"][:5]
        print("\n--- Top-5 Validation Permutation Features (Random Forest) ---")
        for item in top_rf:
            print(f"  {item['feature']:<30} delta_F1 = {item['mean_f1_drop']:+.4f}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cam17", type=Path, default=ROOT / "data/outputs/rehab24_ml_v2/temporal_features_cam17_dev.json")
    parser.add_argument("--cam18", type=Path, default=ROOT / "data/outputs/rehab24_ml_v2/temporal_features_cam18_dev.json")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "data/outputs/rehab24_ml_v2")
    parser.add_argument("--report", type=Path, default=ROOT / "data/outputs/rehab24_ml_v2/ml_suite_comparison_report.json")
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()

    if args.report.exists() and not args.overwrite:
        raise FileExistsError(f"Refusing to overwrite {args.report} (pass --overwrite if intentional)")

    report = {
        "seed": SEED,
        "dataset": "REHAB24-6",
        "protocol": "Subject-disjoint 7-subject LOSO-CV on train + 1-subject validation (test untouched)",
        "cameras": {
            "17": run_camera_suite(args.cam17, args.output_dir, overwrite=args.overwrite),
            "18": run_camera_suite(args.cam18, args.output_dir, overwrite=args.overwrite),
        },
        "limitations": [
            "Development cohort has 7 train subjects and 1 validation subject; held-out test subject remains untouched.",
            "correctness_source is a binary source label from REHAB24-6, not a clinical injury or fault diagnosis.",
            "Camera 17 and Camera 18 observe the same physical repetitions and are evaluated independently.",
        ],
    }

    args.report.parent.mkdir(parents=True, exist_ok=True)
    mode = "w" if args.overwrite else "x"
    with args.report.open(mode, encoding="utf8") as out:
        json.dump(report, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write("\n")

    _print_console_table(report)
    print(f"\nSaved full report to: {args.report}")


if __name__ == "__main__":
    main()
