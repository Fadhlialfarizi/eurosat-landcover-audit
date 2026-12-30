"""Pure, unit-testable statistical calibration and classification evaluation helpers."""

from __future__ import annotations

import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.special import log_softmax, softmax
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, log_loss, precision_recall_fscore_support

from src.config import CLASSES, ECE_NUM_BINS, OUTPUTS_DIR, ensure_dirs


def multiclass_brier_score(y_true: np.ndarray, probs: np.ndarray) -> float:
    """Compute multiclass Brier score: mean_i sum_c (p_ic - 1{y_i == c})^2."""
    y_true = np.asarray(y_true, dtype=np.int64)
    probs = np.asarray(probs, dtype=np.float64)
    n, k = probs.shape
    one_hot = np.zeros((n, k), dtype=np.float64)
    one_hot[np.arange(n), y_true] = 1.0
    return float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))


def compute_ece_and_bins(
    y_true: np.ndarray,
    probs: np.ndarray,
    n_bins: int = ECE_NUM_BINS,
) -> dict:
    """Compute Expected Calibration Error (ECE), MCE, and equal-width reliability bins."""
    y_true = np.asarray(y_true, dtype=np.int64)
    probs = np.asarray(probs, dtype=np.float64)
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    correct = (predictions == y_true).astype(np.float64)

    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    mce = 0.0
    n = len(y_true)
    bins: list[dict] = []

    for i in range(n_bins):
        low = float(edges[i])
        high = float(edges[i + 1])
        if i == 0:
            mask = (confidences >= low) & (confidences <= high)
        else:
            mask = (confidences > low) & (confidences <= high)
        count = int(np.sum(mask))
        if count > 0:
            avg_conf = float(np.mean(confidences[mask]))
            avg_acc = float(np.mean(correct[mask]))
            gap = float(abs(avg_acc - avg_conf))
            ece += (count / n) * gap
            mce = max(mce, gap)
        else:
            avg_conf = None
            avg_acc = None
            gap = None
        bins.append({
            "bin_lower": round(low, 6),
            "bin_upper": round(high, 6),
            "bin_center": round((low + high) / 2.0, 6),
            "count": count,
            "fraction": round(count / n, 6) if n > 0 else 0.0,
            "avg_confidence": round(avg_conf, 6) if avg_conf is not None else None,
            "avg_accuracy": round(avg_acc, 6) if avg_acc is not None else None,
            "gap": round(gap, 6) if gap is not None else None,
        })

    return {
        "n_bins": n_bins,
        "ece": float(ece),
        "mce": float(mce),
        "bins": bins,
    }


def apply_temperature(logits: np.ndarray, temperature: float) -> np.ndarray:
    """Apply positive scalar temperature T to logits and return calibrated softmax probs."""
    if temperature <= 0:
        raise ValueError("Temperature must be strictly positive.")
    scaled = np.asarray(logits, dtype=np.float64) / float(temperature)
    return softmax(scaled, axis=1)


def fit_temperature(val_logits: np.ndarray, val_labels: np.ndarray) -> float:
    """Fit optimal scalar temperature T > 0 strictly by minimizing NLL on validation logits."""
    logits = np.asarray(val_logits, dtype=np.float64)
    labels = np.asarray(val_labels, dtype=np.int64)
    n = len(labels)

    def nll_objective(params: np.ndarray) -> float:
        temp = float(params[0])
        lp = log_softmax(logits / temp, axis=1)
        return float(-np.mean(lp[np.arange(n), labels]))

    res = minimize(
        nll_objective,
        x0=np.array([1.0], dtype=np.float64),
        method="L-BFGS-B",
        bounds=[(0.05, 10.0)],
    )
    return float(res.x[0])


def evaluate_classification(
    y_true: np.ndarray,
    probs: np.ndarray,
    class_names: list[str] = CLASSES,
    n_bins: int = ECE_NUM_BINS,
) -> dict:
    """Compute complete classification, scoring, calibration, per-class, and confusion metrics."""
    y_true = np.asarray(y_true, dtype=np.int64)
    probs = np.asarray(probs, dtype=np.float64)
    probs_clipped = np.clip(probs, 1e-12, 1.0)
    probs_clipped = probs_clipped / probs_clipped.sum(axis=1, keepdims=True)
    y_pred = np.argmax(probs_clipped, axis=1)

    acc = float(accuracy_score(y_true, y_pred))
    macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_true, y_pred, average="weighted", zero_division=0))
    nll = float(log_loss(y_true, probs_clipped, labels=list(range(len(class_names)))))
    brier = multiclass_brier_score(y_true, probs_clipped)
    cal = compute_ece_and_bins(y_true, probs_clipped, n_bins=n_bins)

    prec, rec, f1, supp = precision_recall_fscore_support(
        y_true,
        y_pred,
        labels=list(range(len(class_names))),
        zero_division=0,
    )
    per_class = []
    for i, name in enumerate(class_names):
        per_class.append({
            "class_idx": i,
            "class_name": name,
            "precision": round(float(prec[i]), 6),
            "recall": round(float(rec[i]), 6),
            "f1": round(float(f1[i]), 6),
            "support": int(supp[i]),
        })

    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(class_names))))
    return {
        "n_samples": int(len(y_true)),
        "accuracy": round(acc, 6),
        "macro_f1": round(macro_f1, 6),
        "weighted_f1": round(weighted_f1, 6),
        "log_loss": round(nll, 6),
        "brier_score": round(brier, 6),
        "ece": round(cal["ece"], 6),
        "mce": round(cal["mce"], 6),
        "reliability_bins": cal["bins"],
        "per_class": per_class,
        "confusion_matrix": cm.astype(int).tolist(),
    }


def run_calibration_audit() -> dict:
    """Fit Temperature Scaling on ResNet18 val logits and audit once on test logits."""
    ensure_dirs()
    val_npz = np.load(OUTPUTS_DIR / "resnet18_val_outputs.npz", allow_pickle=False)
    test_npz = np.load(OUTPUTS_DIR / "resnet18_test_outputs.npz", allow_pickle=False)

    val_logits = val_npz["logits"]
    val_labels = val_npz["labels"]
    val_ids = val_npz["image_ids"]

    test_logits = test_npz["logits"]
    test_labels = test_npz["labels"]
    test_ids = test_npz["image_ids"]

    val_probs_before = apply_temperature(val_logits, 1.0)
    test_probs_before = apply_temperature(test_logits, 1.0)

    temperature = fit_temperature(val_logits, val_labels)
    val_probs_after = apply_temperature(val_logits, temperature)
    test_probs_after = apply_temperature(test_logits, temperature)

    val_before_metrics = evaluate_classification(val_labels, val_probs_before, CLASSES, ECE_NUM_BINS)
    val_after_metrics = evaluate_classification(val_labels, val_probs_after, CLASSES, ECE_NUM_BINS)
    test_before_metrics = evaluate_classification(test_labels, test_probs_before, CLASSES, ECE_NUM_BINS)
    test_after_metrics = evaluate_classification(test_labels, test_probs_after, CLASSES, ECE_NUM_BINS)

    np.savez_compressed(
        OUTPUTS_DIR / "resnet18_calibrated_probs.npz",
        temperature=np.array([temperature], dtype=np.float64),
        val_image_ids=val_ids,
        val_labels=val_labels,
        val_probs_raw=val_probs_before.astype(np.float32),
        val_probs_cal=val_probs_after.astype(np.float32),
        test_image_ids=test_ids,
        test_labels=test_labels,
        test_probs_raw=test_probs_before.astype(np.float32),
        test_probs_cal=test_probs_after.astype(np.float32),
    )

    report = {
        "method": "Post-hoc Temperature Scaling (Guo et al. 2017)",
        "fitted_on": "val split only (NLL minimization via L-BFGS-B)",
        "evaluated_on": "test split (single untouched holdout evaluation)",
        "temperature": round(temperature, 6),
        "n_bins": ECE_NUM_BINS,
        "val_before": val_before_metrics,
        "val_after": val_after_metrics,
        "test_before": test_before_metrics,
        "test_after": test_after_metrics,
        "test_deltas": {
            "ece_delta": round(test_after_metrics["ece"] - test_before_metrics["ece"], 6),
            "mce_delta": round(test_after_metrics["mce"] - test_before_metrics["mce"], 6),
            "log_loss_delta": round(test_after_metrics["log_loss"] - test_before_metrics["log_loss"], 6),
            "brier_delta": round(test_after_metrics["brier_score"] - test_before_metrics["brier_score"], 6),
            "accuracy_delta": round(test_after_metrics["accuracy"] - test_before_metrics["accuracy"], 6),
        },
    }
    out_path = OUTPUTS_DIR / "calibration_report.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print(
        f"[calibration] T*={temperature:.4f} | Test ECE: {test_before_metrics['ece']:.4f} -> "
        f"{test_after_metrics['ece']:.4f} | Log-Loss: {test_before_metrics['log_loss']:.4f} -> "
        f"{test_after_metrics['log_loss']:.4f} | Brier: {test_before_metrics['brier_score']:.4f} -> "
        f"{test_after_metrics['brier_score']:.4f}"
    )
    return report


def main() -> int:
    run_calibration_audit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
