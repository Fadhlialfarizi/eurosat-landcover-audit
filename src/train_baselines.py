"""Train classical baseline models (Logistic Regression, Random Forest, LightGBM)."""

from __future__ import annotations

import json
import sys
import time

import lightgbm as lgb
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.audit_calibration import evaluate_classification
from src.config import CLASSES, OUTPUTS_DIR, SEED, ensure_dirs


def run_baselines() -> dict:
    ensure_dirs()
    feat_path = OUTPUTS_DIR / "classical_features.npz"
    if not feat_path.exists():
        raise FileNotFoundError(f"Missing {feat_path}. Run src.features_classical first.")

    data = np.load(feat_path, allow_pickle=False)
    X = data["X"]
    y = data["y"]
    splits = data["splits"]
    feature_names = [str(n) for n in data["feature_names"]]

    train_mask = splits == "train"
    val_mask = splits == "val"
    test_mask = splits == "test"

    X_train, y_train = X[train_mask], y[train_mask]
    X_val, y_val = X[val_mask], y[val_mask]
    X_test, y_test = X[test_mask], y[test_mask]

    print(f"[baselines] Shapes: train={X_train.shape}, val={X_val.shape}, test={X_test.shape}")
    results: dict = {
        "feature_count": int(X.shape[1]),
        "feature_groups": {
            "rgb_channel_stats": 30,
            "chromaticity_and_ratios": 9,
            "rgb_histograms_8bin": 24,
            "grayscale_summary": 2,
            "glcm_texture_d1_d2": 12,
        },
        "models": {},
    }
    saved_probs: dict[str, np.ndarray] = {"y_val": y_val, "y_test": y_test}

    # 1. Logistic Regression (C tuned strictly on val Macro-F1)
    print("[baselines] Tuning Logistic Regression on val...")
    best_lr = None
    best_lr_c = None
    best_lr_val_f1 = -1.0
    t0 = time.perf_counter()
    for c_val in (0.1, 1.0, 5.0):
        pipe = Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(C=c_val, max_iter=1500, random_state=SEED)),
        ])
        pipe.fit(X_train, y_train)
        val_pred = pipe.predict(X_val)
        vf1 = float(f1_score(y_val, val_pred, average="macro"))
        print(f"  LR C={c_val}: val Macro-F1={vf1:.4f}")
        if vf1 > best_lr_val_f1:
            best_lr_val_f1 = vf1
            best_lr_c = c_val
            best_lr = pipe
    lr_time = time.perf_counter() - t0
    lr_val_probs = best_lr.predict_proba(X_val)
    lr_test_probs = best_lr.predict_proba(X_test)
    results["models"]["logistic_regression"] = {
        "label": "Logistic Regression (RGB+GLCM)",
        "family": "Linear Classical",
        "best_params": {"C": best_lr_c, "max_iter": 1500, "scaler": "StandardScaler"},
        "fit_seconds": round(lr_time, 2),
        "val": evaluate_classification(y_val, lr_val_probs, CLASSES),
        "test": evaluate_classification(y_test, lr_test_probs, CLASSES),
    }
    saved_probs["logreg_val"] = lr_val_probs.astype(np.float32)
    saved_probs["logreg_test"] = lr_test_probs.astype(np.float32)

    # 2. Random Forest (max_depth tuned strictly on val Macro-F1)
    print("[baselines] Tuning Random Forest on val...")
    best_rf = None
    best_rf_depth = None
    best_rf_val_f1 = -1.0
    t0 = time.perf_counter()
    for depth in (20, None):
        rf = RandomForestClassifier(
            n_estimators=300,
            max_depth=depth,
            random_state=SEED,
            n_jobs=-1,
        )
        rf.fit(X_train, y_train)
        val_pred = rf.predict(X_val)
        vf1 = float(f1_score(y_val, val_pred, average="macro"))
        print(f"  RF max_depth={depth}: val Macro-F1={vf1:.4f}")
        if vf1 > best_rf_val_f1:
            best_rf_val_f1 = vf1
            best_rf_depth = depth
            best_rf = rf
    rf_time = time.perf_counter() - t0
    rf_val_probs = best_rf.predict_proba(X_val)
    rf_test_probs = best_rf.predict_proba(X_test)
    rf_imp_idx = np.argsort(best_rf.feature_importances_)[::-1][:15]
    results["models"]["random_forest"] = {
        "label": "Random Forest (RGB+GLCM)",
        "family": "Tree Ensemble",
        "best_params": {"n_estimators": 300, "max_depth": best_rf_depth},
        "fit_seconds": round(rf_time, 2),
        "top_features": [
            {"name": feature_names[i], "importance": round(float(best_rf.feature_importances_[i]), 5)}
            for i in rf_imp_idx
        ],
        "val": evaluate_classification(y_val, rf_val_probs, CLASSES),
        "test": evaluate_classification(y_test, rf_test_probs, CLASSES),
    }
    saved_probs["rf_val"] = rf_val_probs.astype(np.float32)
    saved_probs["rf_test"] = rf_test_probs.astype(np.float32)

    # 3. LightGBM (early stopping strictly on val)
    print("[baselines] Training LightGBM with early stopping on val...")
    t0 = time.perf_counter()
    gbm = lgb.LGBMClassifier(
        objective="multiclass",
        num_class=len(CLASSES),
        n_estimators=700,
        learning_rate=0.05,
        num_leaves=31,
        subsample=0.85,
        subsample_freq=1,
        colsample_bytree=0.85,
        random_state=SEED,
        n_jobs=-1,
        verbose=-1,
    )
    gbm.fit(
        X_train,
        y_train,
        eval_set=[(X_val, y_val)],
        callbacks=[lgb.early_stopping(stopping_rounds=40, verbose=False)],
    )
    gbm_time = time.perf_counter() - t0
    gbm_val_probs = gbm.predict_proba(X_val)
    gbm_test_probs = gbm.predict_proba(X_test)
    imp_raw = gbm.feature_importances_.astype(np.float64)
    imp_norm = imp_raw / max(1.0, imp_raw.sum())
    gbm_imp_idx = np.argsort(imp_norm)[::-1][:15]
    results["models"]["lightgbm"] = {
        "label": "LightGBM (RGB+GLCM)",
        "family": "Gradient Boosting",
        "best_params": {
            "best_iteration": int(gbm.best_iteration_),
            "learning_rate": 0.05,
            "num_leaves": 31,
        },
        "fit_seconds": round(gbm_time, 2),
        "top_features": [
            {"name": feature_names[i], "importance": round(float(imp_norm[i]), 5)}
            for i in gbm_imp_idx
        ],
        "val": evaluate_classification(y_val, gbm_val_probs, CLASSES),
        "test": evaluate_classification(y_test, gbm_test_probs, CLASSES),
    }
    saved_probs["lgbm_val"] = gbm_val_probs.astype(np.float32)
    saved_probs["lgbm_test"] = gbm_test_probs.astype(np.float32)

    out_json = OUTPUTS_DIR / "baselines_results.json"
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    np.savez_compressed(OUTPUTS_DIR / "baselines_probs.npz", **saved_probs)

    for key, info in results["models"].items():
        m = info["test"]
        print(
            f"[baselines] {key:20s} | Test Acc={m['accuracy']:.4f} | Macro-F1={m['macro_f1']:.4f} | "
            f"LogLoss={m['log_loss']:.4f} | Brier={m['brier_score']:.4f} | ECE={m['ece']:.4f}"
        )
    return results


def main() -> int:
    run_baselines()
    return 0


if __name__ == "__main__":
    sys.exit(main())
