"""Export validated static JSON artifacts to docs/data/ and enforce asset size budget."""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone

from src.config import (
    CLASS_LABELS,
    CLASSES,
    DOCS_ASSETS_DIR,
    DOCS_DATA_DIR,
    MAX_WEB_ASSETS_MB,
    OUTPUTS_DIR,
    ensure_dirs,
)


def compute_dir_size_bytes(directory) -> int:
    return sum(p.stat().st_size for p in directory.rglob("*") if p.is_file())


def load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path, obj) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)


def export_all() -> dict:
    ensure_dirs()
    dataset = load_json(OUTPUTS_DIR / "dataset_summary.json")
    baselines = load_json(OUTPUTS_DIR / "baselines_results.json")
    history = load_json(OUTPUTS_DIR / "resnet18_history.json")
    calibration = load_json(OUTPUTS_DIR / "calibration_report.json")
    conformal = load_json(OUTPUTS_DIR / "conformal_report.json")
    stress = load_json(OUTPUTS_DIR / "stress_test_report.json")
    gradcam = load_json(OUTPUTS_DIR / "gradcam_samples.json")

    assets_bytes = compute_dir_size_bytes(DOCS_ASSETS_DIR)
    assets_mb = assets_bytes / (1024 * 1024)
    if assets_mb > MAX_WEB_ASSETS_MB:
        raise RuntimeError(
            f"docs/assets/ size ({assets_mb:.2f} MB) exceeds maximum budget of {MAX_WEB_ASSETS_MB:.2f} MB!"
        )

    # 1. summary.json
    model_comparison = []
    for key in ("logistic_regression", "random_forest", "lightgbm"):
        info = baselines["models"][key]
        tm = info["test"]
        vm = info["val"]
        model_comparison.append({
            "key": key,
            "label": info["label"],
            "family": info["family"],
            "val_accuracy": vm["accuracy"],
            "val_macro_f1": vm["macro_f1"],
            "test_accuracy": tm["accuracy"],
            "test_macro_f1": tm["macro_f1"],
            "test_log_loss": tm["log_loss"],
            "test_brier_score": tm["brier_score"],
            "test_ece": tm["ece"],
            "fit_seconds": info["fit_seconds"],
            "per_class": tm["per_class"],
            "best_params": info["best_params"],
        })

    model_comparison.append({
        "key": "resnet18_raw",
        "label": "ResNet18 (Raw Logits)",
        "family": "Transfer Learning CNN",
        "val_accuracy": calibration["val_before"]["accuracy"],
        "val_macro_f1": calibration["val_before"]["macro_f1"],
        "test_accuracy": calibration["test_before"]["accuracy"],
        "test_macro_f1": calibration["test_before"]["macro_f1"],
        "test_log_loss": calibration["test_before"]["log_loss"],
        "test_brier_score": calibration["test_before"]["brier_score"],
        "test_ece": calibration["test_before"]["ece"],
        "fit_seconds": history["total_train_seconds"],
        "per_class": calibration["test_before"]["per_class"],
        "best_params": {"best_epoch": history["best_epoch"], "img_size": history["img_size"]},
    })
    model_comparison.append({
        "key": "resnet18_calibrated",
        "label": "ResNet18 (Temp Scaled)",
        "family": "Transfer Learning CNN (Calibrated)",
        "val_accuracy": calibration["val_after"]["accuracy"],
        "val_macro_f1": calibration["val_after"]["macro_f1"],
        "test_accuracy": calibration["test_after"]["accuracy"],
        "test_macro_f1": calibration["test_after"]["macro_f1"],
        "test_log_loss": calibration["test_after"]["log_loss"],
        "test_brier_score": calibration["test_after"]["brier_score"],
        "test_ece": calibration["test_after"]["ece"],
        "fit_seconds": history["total_train_seconds"],
        "per_class": calibration["test_after"]["per_class"],
        "best_params": {
            "best_epoch": history["best_epoch"],
            "img_size": history["img_size"],
            "temperature": calibration["temperature"],
        },
    })

    summary_out = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "dataset": {
            "name": dataset["dataset_name"],
            "geographic_domain": dataset["geographic_domain"],
            "source_url": dataset["source_url"],
            "total_images": dataset["total_images"],
            "image_size": dataset["image_size"],
            "channels": dataset["channels"],
            "num_classes": dataset["num_classes"],
            "classes": CLASSES,
            "class_labels": CLASS_LABELS,
            "seed": dataset["seed"],
            "split_strategy": dataset["split_strategy"],
            "split_counts": dataset["split_counts"],
            "duplicate_md5_groups": dataset["duplicate_md5_groups"],
            "leakage_checks": dataset["leakage_checks"],
            "class_distribution": dataset["class_distribution"],
        },
        "training": {
            "device": history["device"],
            "img_size": history["img_size"],
            "batch_size": history["batch_size"],
            "epochs_total": history["epochs_total"],
            "best_epoch": history["best_epoch"],
            "total_train_seconds": history["total_train_seconds"],
            "optimizer": history["optimizer"],
            "scheduler": history["scheduler"],
            "history": history["history"],
        },
        "classical_features": {
            "feature_count": baselines["feature_count"],
            "feature_groups": baselines["feature_groups"],
            "lgbm_top_features": baselines["models"]["lightgbm"].get("top_features", []),
            "rf_top_features": baselines["models"]["random_forest"].get("top_features", []),
        },
        "models": model_comparison,
        "highlights": {
            "best_baseline_key": max(
                ("logistic_regression", "random_forest", "lightgbm"),
                key=lambda k: baselines["models"][k]["test"]["macro_f1"],
            ),
            "temperature": calibration["temperature"],
            "ece_before": calibration["test_before"]["ece"],
            "ece_after": calibration["test_after"]["ece"],
            "conformal_05_coverage": conformal["alphas"]["0.05"]["empirical_coverage"],
            "conformal_05_avg_size": conformal["alphas"]["0.05"]["avg_set_size"],
            "conformal_10_coverage": conformal["alphas"]["0.10"]["empirical_coverage"],
            "conformal_10_avg_size": conformal["alphas"]["0.10"]["avg_set_size"],
            "clean_accuracy": stress["corruptions"]["fog_haze"][0]["accuracy"],
            "fog_s4_accuracy": stress["corruptions"]["fog_haze"][-1]["accuracy"],
            "brightness_s4_accuracy": stress["corruptions"]["brightness_drop"][-1]["accuracy"],
            "noise_s4_accuracy": stress["corruptions"]["gaussian_noise"][-1]["accuracy"],
        },
        "assets_budget": {
            "total_bytes": assets_bytes,
            "total_mb": round(assets_mb, 3),
            "max_mb": MAX_WEB_ASSETS_MB,
            "within_budget": bool(assets_mb <= MAX_WEB_ASSETS_MB),
        },
    }
    write_json(DOCS_DATA_DIR / "summary.json", summary_out)

    # 2. confusion_matrix.json
    def top_confusions(cm: list[list[int]], limit: int = 8) -> list[dict]:
        pairs = []
        for t in range(len(CLASSES)):
            row_sum = max(1, sum(cm[t]))
            for p in range(len(CLASSES)):
                if t != p and cm[t][p] > 0:
                    pairs.append({
                        "true_idx": t,
                        "true_class": CLASSES[t],
                        "pred_idx": p,
                        "pred_class": CLASSES[p],
                        "count": int(cm[t][p]),
                        "row_pct": round(cm[t][p] / row_sum, 6),
                    })
        pairs.sort(key=lambda d: (-d["count"], d["true_class"], d["pred_class"]))
        return pairs[:limit]

    cm_models = {
        "resnet18_calibrated": {
            "label": "ResNet18 (Temp Scaled)",
            "matrix": calibration["test_after"]["confusion_matrix"],
            "accuracy": calibration["test_after"]["accuracy"],
            "macro_f1": calibration["test_after"]["macro_f1"],
            "top_pairs": top_confusions(calibration["test_after"]["confusion_matrix"]),
        },
        "lightgbm": {
            "label": "LightGBM (RGB+GLCM)",
            "matrix": baselines["models"]["lightgbm"]["test"]["confusion_matrix"],
            "accuracy": baselines["models"]["lightgbm"]["test"]["accuracy"],
            "macro_f1": baselines["models"]["lightgbm"]["test"]["macro_f1"],
            "top_pairs": top_confusions(baselines["models"]["lightgbm"]["test"]["confusion_matrix"]),
        },
        "random_forest": {
            "label": "Random Forest (RGB+GLCM)",
            "matrix": baselines["models"]["random_forest"]["test"]["confusion_matrix"],
            "accuracy": baselines["models"]["random_forest"]["test"]["accuracy"],
            "macro_f1": baselines["models"]["random_forest"]["test"]["macro_f1"],
            "top_pairs": top_confusions(baselines["models"]["random_forest"]["test"]["confusion_matrix"]),
        },
        "logistic_regression": {
            "label": "Logistic Regression (RGB+GLCM)",
            "matrix": baselines["models"]["logistic_regression"]["test"]["confusion_matrix"],
            "accuracy": baselines["models"]["logistic_regression"]["test"]["accuracy"],
            "macro_f1": baselines["models"]["logistic_regression"]["test"]["macro_f1"],
            "top_pairs": top_confusions(baselines["models"]["logistic_regression"]["test"]["confusion_matrix"]),
        },
    }
    write_json(
        DOCS_DATA_DIR / "confusion_matrix.json",
        {
            "classes": CLASSES,
            "class_labels": CLASS_LABELS,
            "test_total": dataset["split_counts"]["test"],
            "default_model": "resnet18_calibrated",
            "models": cm_models,
        },
    )

    # 3. calibration_conformal.json
    write_json(
        DOCS_DATA_DIR / "calibration_conformal.json",
        {
            "calibration": {
                "method": calibration["method"],
                "fitted_on": calibration["fitted_on"],
                "evaluated_on": calibration["evaluated_on"],
                "temperature": calibration["temperature"],
                "n_bins": calibration["n_bins"],
                "val_before": {
                    "ece": calibration["val_before"]["ece"],
                    "mce": calibration["val_before"]["mce"],
                    "log_loss": calibration["val_before"]["log_loss"],
                    "brier_score": calibration["val_before"]["brier_score"],
                },
                "val_after": {
                    "ece": calibration["val_after"]["ece"],
                    "mce": calibration["val_after"]["mce"],
                    "log_loss": calibration["val_after"]["log_loss"],
                    "brier_score": calibration["val_after"]["brier_score"],
                },
                "test_before": {
                    "ece": calibration["test_before"]["ece"],
                    "mce": calibration["test_before"]["mce"],
                    "log_loss": calibration["test_before"]["log_loss"],
                    "brier_score": calibration["test_before"]["brier_score"],
                    "accuracy": calibration["test_before"]["accuracy"],
                    "reliability_bins": calibration["test_before"]["reliability_bins"],
                },
                "test_after": {
                    "ece": calibration["test_after"]["ece"],
                    "mce": calibration["test_after"]["mce"],
                    "log_loss": calibration["test_after"]["log_loss"],
                    "brier_score": calibration["test_after"]["brier_score"],
                    "accuracy": calibration["test_after"]["accuracy"],
                    "reliability_bins": calibration["test_after"]["reliability_bins"],
                },
                "test_deltas": calibration["test_deltas"],
            },
            "conformal": conformal,
        },
    )

    # 4. stress_test.json
    write_json(DOCS_DATA_DIR / "stress_test.json", stress)

    # 5. samples.json
    write_json(
        DOCS_DATA_DIR / "samples.json",
        {
            "classes": CLASSES,
            "class_labels": CLASS_LABELS,
            "method": gradcam["method"],
            "total_test_images": gradcam["total_test_images"],
            "total_test_misclassified": gradcam["total_test_misclassified"],
            "total_test_uncertain_05": gradcam["total_test_uncertain_05"],
            "exported_count": gradcam["exported_count"],
            "samples": gradcam["samples"],
        },
    )

    print(
        f"[export] Wrote 5 JSON files to {DOCS_DATA_DIR} | "
        f"docs/assets size: {assets_mb:.2f} MB / {MAX_WEB_ASSETS_MB:.2f} MB"
    )
    return summary_out


def main() -> int:
    export_all()
    return 0


if __name__ == "__main__":
    sys.exit(main())
