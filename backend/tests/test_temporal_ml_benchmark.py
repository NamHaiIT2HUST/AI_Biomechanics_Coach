"""Unit tests for 23-feature temporal extraction and 6-model REHAB24-6 ML benchmark suite."""
from __future__ import annotations

import json
from pathlib import Path
import sys

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai" / "data"))

from benchmark_rehab24_ml_suite import run_camera_suite
from extract_rehab24_temporal_features import (
    ALL_MODEL_FEATURES,
    STATIC_FEATURES,
    TEMPORAL_FEATURES,
    build_temporal_rep_features,
)


def test_build_temporal_rep_features_produces_23_finite_model_features():
    assert len(STATIC_FEATURES) == 11
    assert len(TEMPORAL_FEATURES) == 12
    assert len(ALL_MODEL_FEATURES) == 23

    t = np.linspace(0.0, np.pi * 2, 45)
    signals = {
        "knee": 130.0 + 40.0 * np.cos(t),  # starts 170 -> bottom 90 -> ends 170
        "hip": 135.0 + 35.0 * np.cos(t),
        "trunk": 25.0 - 15.0 * np.cos(t),  # starts 10 -> bottom 40 -> ends 10
        "shin": 18.0 - 10.0 * np.cos(t),   # starts 8 -> bottom 28 -> ends 8
        "min_vis": np.full(45, 0.92),
    }
    rep = {
        "start_frame": 0,
        "bottom_frame": 22,
        "end_frame": 44,
        "total_duration_s": 1.5,
        "eccentric_duration_s": 0.75,
        "concentric_duration_s": 0.75,
        "pause_duration_s": 0.1,
        "min_knee_angle": 90.0,
        "trunk_lean_at_bottom": 40.0,
    }
    feats = build_temporal_rep_features(rep, signals, fps=30.0)
    for name in ALL_MODEL_FEATURES:
        assert name in feats
        assert feats[name] is not None
        assert np.isfinite(feats[name])
    assert abs(feats["knee_phase_50"] - 90.0) < 2.0
    assert abs(feats["trunk_shin_diff"] - 12.0) < 2.0
    assert feats["peak_concentric_vel"] > 0.0
    assert 0.0 < feats["smoothness_score"] <= 100.0


def _make_synthetic_sample(idx: int, subject_id: str, split: str, label: int, rng: np.random.Generator) -> dict:
    # Separable biomechanics distribution for class 1 (good) vs class 0 (fault)
    knee = float(rng.normal(88.0 if label == 1 else 112.0, 4.0))
    trunk = float(rng.normal(33.0 if label == 1 else 51.0, 3.5))
    shin = float(rng.normal(28.0, 2.5))
    feats = {name: 1.0 for name in ALL_MODEL_FEATURES}
    feats.update(
        {
            "min_knee_angle": knee,
            "knee_rom": 170.0 - knee,
            "min_hip_angle": knee + 5.0,
            "hip_rom": 165.0 - knee,
            "trunk_lean_at_bottom": trunk,
            "max_trunk_lean": trunk + 2.0,
            "eccentric_duration_s": 1.2,
            "concentric_duration_s": 1.1,
            "pause_duration_s": 0.15,
            "total_duration_s": 2.3,
            "eccentric_ratio": 1.2 / 2.3,
            "shin_angle_at_bottom": shin,
            "trunk_shin_diff": trunk - shin,
            "peak_eccentric_vel": float(rng.normal(95.0, 8.0)),
            "peak_concentric_vel": float(rng.normal(105.0 if label == 1 else 78.0, 8.0)),
            "concentric_eccentric_vel_ratio": 1.05 if label == 1 else 0.82,
            "smoothness_score": float(rng.normal(86.0 if label == 1 else 68.0, 4.0)),
            "knee_phase_25": (170.0 + knee) / 2.0,
            "knee_phase_50": knee,
            "knee_phase_75": (170.0 + knee) / 2.0 + (0.0 if label == 1 else 6.0),
            "trunk_phase_25": trunk * 0.65,
            "trunk_phase_50": trunk,
            "trunk_phase_75": trunk * (0.65 if label == 1 else 0.92),
            "min_visibility_in_rep": 0.9,
        }
    )
    return {
        "sample_id": f"s_{idx}",
        "video_id": f"PM_{subject_id}",
        "subject_id": subject_id,
        "camera": "18",
        "split": split,
        "label": label,
        "features": feats,
    }


def test_run_camera_suite_trains_6_models_ablation_and_blocks_leakage(tmp_path: Path):
    rng = np.random.default_rng(42)
    samples = []
    idx = 0
    for sub in ("S1", "S2", "S3"):
        for lbl in (0, 0, 1, 1, 1):
            idx += 1
            samples.append(_make_synthetic_sample(idx, sub, "train", lbl, rng))
    for lbl in (0, 0, 1, 1, 1):
        idx += 1
        samples.append(_make_synthetic_sample(idx, "S_VAL", "validation", lbl, rng))

    feat_file = tmp_path / "features_c18.json"
    feat_file.write_text(json.dumps({"camera": "18", "samples": samples}), encoding="utf8")

    out_dir = tmp_path / "models_out"
    res = run_camera_suite(feat_file, out_dir)
    for model_key in ("majority", "rule", "logreg", "random_forest", "xgboost", "mlp"):
        assert model_key in res["loso_train_combined_23"]["overall_oof"]
        assert model_key in res["validation_combined_23"]

    # Separable cohort -> ML models achieve high macro F1
    assert res["loso_train_combined_23"]["overall_oof"]["random_forest"]["macro_f1"] > 0.8
    assert res["loso_train_combined_23"]["overall_oof"]["xgboost"]["macro_f1"] > 0.8
    assert "static_11" in res["ablation_loso_train"]["random_forest"]
    assert "combined_23" in res["ablation_loso_train"]["xgboost"]
    assert len(res["explainability"]["validation_permutation_importance"]["random_forest"]["top_features"]) == 10

    # Rejects held-out test split if accidentally passed
    bad_samples = samples + [_make_synthetic_sample(999, "S_TEST", "test", 1, rng)]
    bad_file = tmp_path / "bad_test.json"
    bad_file.write_text(json.dumps({"camera": "18", "samples": bad_samples}), encoding="utf8")
    with pytest.raises(ValueError, match="test split is forbidden"):
        run_camera_suite(bad_file, tmp_path / "bad_out")
