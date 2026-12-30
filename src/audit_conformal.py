"""Split Conformal Prediction (LAC nonconformity score) strictly fitted on val."""

from __future__ import annotations

import json
import math
import sys

import numpy as np

from src.config import CLASSES, CONFORMAL_ALPHAS, OUTPUTS_DIR, ensure_dirs


def fit_split_conformal(cal_probs: np.ndarray, cal_labels: np.ndarray, alpha: float) -> float:
    """Compute finite-sample split conformal quantile q_hat for s_i = 1 - p(y_i | x_i)."""
    if not (0.0 < alpha < 1.0):
        raise ValueError("alpha must be strictly between 0 and 1.")
    probs = np.asarray(cal_probs, dtype=np.float64)
    labels = np.asarray(cal_labels, dtype=np.int64)
    n = len(labels)
    if n == 0:
        raise ValueError("Calibration set cannot be empty.")

    scores = 1.0 - probs[np.arange(n), labels]
    q_level = min(1.0, math.ceil((n + 1) * (1.0 - alpha)) / n)
    q_hat = float(np.quantile(scores, q_level, method="higher"))
    return q_hat


def predict_conformal_sets(probs: np.ndarray, q_hat: float) -> np.ndarray:
    """Return boolean mask [N, K] where class c is included iff (1 - p_c) <= q_hat."""
    p = np.asarray(probs, dtype=np.float64)
    return (1.0 - p) <= float(q_hat) + 1e-12


def evaluate_conformal(
    y_true: np.ndarray,
    probs: np.ndarray,
    q_hat: float,
    class_names: list[str] = CLASSES,
    alpha: float = 0.05,
) -> dict:
    """Evaluate empirical coverage, set size stats, and class-conditional metrics."""
    y_true = np.asarray(y_true, dtype=np.int64)
    probs = np.asarray(probs, dtype=np.float64)
    set_mask = predict_conformal_sets(probs, q_hat)
    n = len(y_true)
    covered = set_mask[np.arange(n), y_true]
    sizes = np.sum(set_mask, axis=1)

    hist = {
        "0": int(np.sum(sizes == 0)),
        "1": int(np.sum(sizes == 1)),
        "2": int(np.sum(sizes == 2)),
        "3+": int(np.sum(sizes >= 3)),
    }

    per_class = []
    for i, name in enumerate(class_names):
        m = y_true == i
        if np.sum(m) == 0:
            cov = 0.0
            avg_sz = 0.0
            multi_rt = 0.0
        else:
            cov = float(np.mean(covered[m]))
            avg_sz = float(np.mean(sizes[m]))
            multi_rt = float(np.mean(sizes[m] > 1))
        per_class.append({
            "class_idx": i,
            "class_name": name,
            "count": int(np.sum(m)),
            "empirical_coverage": round(cov, 6),
            "avg_set_size": round(avg_sz, 4),
            "multi_set_rate": round(multi_rt, 6),
        })

    return {
        "alpha": float(alpha),
        "target_coverage": round(1.0 - float(alpha), 4),
        "q_hat": round(float(q_hat), 6),
        "prob_threshold": round(max(0.0, 1.0 - float(q_hat)), 6),
        "n_samples": int(n),
        "empirical_coverage": round(float(np.mean(covered)), 6),
        "coverage_gap": round(float(np.mean(covered) - (1.0 - float(alpha))), 6),
        "avg_set_size": round(float(np.mean(sizes)), 4),
        "median_set_size": float(np.median(sizes)),
        "empty_set_rate": round(float(np.mean(sizes == 0)), 6),
        "singleton_rate": round(float(np.mean(sizes == 1)), 6),
        "multi_set_rate": round(float(np.mean(sizes > 1)), 6),
        "set_size_histogram": hist,
        "per_class": per_class,
    }


def run_conformal_audit() -> dict:
    ensure_dirs()
    cal_npz = np.load(OUTPUTS_DIR / "resnet18_calibrated_probs.npz", allow_pickle=False)
    val_probs = cal_npz["val_probs_cal"]
    val_labels = cal_npz["val_labels"]
    test_probs = cal_npz["test_probs_cal"]
    test_labels = cal_npz["test_labels"]
    test_ids = cal_npz["test_image_ids"]

    results: dict = {
        "method": "Split Conformal Prediction (LAC: s = 1 - p_y)",
        "calibrated_on": "val split (post-temperature-scaling probabilities)",
        "evaluated_on": "test split (single untouched holdout evaluation)",
        "n_calibration": int(len(val_labels)),
        "n_test": int(len(test_labels)),
        "alphas": {},
    }
    saved_arrays: dict[str, np.ndarray] = {"test_image_ids": test_ids, "test_labels": test_labels}

    for alpha in CONFORMAL_ALPHAS:
        key = f"{alpha:.2f}"
        q_hat = fit_split_conformal(val_probs, val_labels, alpha)
        test_eval = evaluate_conformal(test_labels, test_probs, q_hat, CLASSES, alpha)
        results["alphas"][key] = test_eval
        mask = predict_conformal_sets(test_probs, q_hat)
        saved_arrays[f"mask_{key.replace('.', '_')}"] = mask
        saved_arrays[f"q_hat_{key.replace('.', '_')}"] = np.array([q_hat], dtype=np.float64)
        print(
            f"[conformal] alpha={key} | q_hat={q_hat:.4f} (p >= {1-q_hat:.4f}) | "
            f"Test coverage={test_eval['empirical_coverage']:.4f} (target {1-alpha:.2f}) | "
            f"Avg size={test_eval['avg_set_size']:.4f} | Multi={test_eval['multi_set_rate']:.4f}"
        )

    with open(OUTPUTS_DIR / "conformal_report.json", "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    np.savez_compressed(OUTPUTS_DIR / "test_conformal_sets.npz", **saved_arrays)
    return results


def main() -> int:
    run_conformal_audit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
