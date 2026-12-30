"""Deterministic robustness stress test (fog/haze, brightness drop, Gaussian noise)."""

from __future__ import annotations

import json
import sys
import time

import numpy as np
import torch
from PIL import Image
from scipy.ndimage import gaussian_filter
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from torchvision.transforms import InterpolationMode

from src.audit_calibration import apply_temperature, evaluate_classification
from src.audit_conformal import evaluate_conformal
from src.config import (
    CLASSES,
    DOCS_STRESS_DIR,
    IMAGENET_MEAN,
    IMAGENET_STD,
    IMG_SIZE,
    MODELS_DIR,
    NUM_CLASSES,
    OUTPUTS_DIR,
    RAW_DIR,
    SAMPLE_EXPORT_SIZE,
    SEED,
    STRESS_LEVELS,
    STRESS_PARAMS,
    WEBP_QUALITY,
    ensure_dirs,
)
from src.train_resnet18 import build_resnet18, load_split_rows


def apply_fog_haze(img_float: np.ndarray, severity: int) -> np.ndarray:
    """Apply atmospheric haze veil + mild blur. Input/output float32 in [0, 1]."""
    params = STRESS_PARAMS["fog_haze"]
    beta = params["beta"][severity]
    sigma = params["blur_sigma"][severity]
    airlight = params["airlight"][severity]
    out = img_float.astype(np.float32)
    if sigma > 0:
        out = np.stack([gaussian_filter(out[:, :, c], sigma=sigma) for c in range(3)], axis=2)
    if beta > 0:
        out = (1.0 - beta) * out + beta * airlight
    return np.clip(out, 0.0, 1.0).astype(np.float32)


def apply_brightness_drop(img_float: np.ndarray, severity: int) -> np.ndarray:
    """Simulate underexposure / heavy shadow brightness drop. Input/output in [0, 1]."""
    factor = STRESS_PARAMS["brightness_drop"]["factor"][severity]
    return np.clip(img_float.astype(np.float32) * factor, 0.0, 1.0).astype(np.float32)


def apply_gaussian_noise(
    img_float: np.ndarray,
    severity: int,
    rng: np.random.Generator | None = None,
) -> np.ndarray:
    """Add zero-mean Gaussian sensor noise. Input/output in [0, 1]."""
    sigma = STRESS_PARAMS["gaussian_noise"]["sigma"][severity]
    if sigma <= 0:
        return np.clip(img_float.astype(np.float32), 0.0, 1.0).astype(np.float32)
    gen = rng if rng is not None else np.random.default_rng(SEED)
    noise = gen.normal(0.0, sigma, size=img_float.shape).astype(np.float32)
    return np.clip(img_float.astype(np.float32) + noise, 0.0, 1.0).astype(np.float32)


def apply_corruption(img_float: np.ndarray, name: str, severity: int, seed: int) -> np.ndarray:
    if severity == 0:
        return np.clip(img_float.astype(np.float32), 0.0, 1.0).astype(np.float32)
    if name == "fog_haze":
        return apply_fog_haze(img_float, severity)
    if name == "brightness_drop":
        return apply_brightness_drop(img_float, severity)
    if name == "gaussian_noise":
        rng = np.random.default_rng(seed)
        return apply_gaussian_noise(img_float, severity, rng=rng)
    raise ValueError(f"Unknown corruption: {name}")


class CorruptedTestDataset(Dataset):
    def __init__(self, rows: list[dict], corruption: str, severity: int, img_size: int = IMG_SIZE):
        self.rows = rows
        self.corruption = corruption
        self.severity = severity
        self.post_tf = transforms.Compose([
            transforms.Resize((img_size, img_size), interpolation=InterpolationMode.BICUBIC),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ])

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int):
        row = self.rows[idx]
        with Image.open(RAW_DIR / row["rel_path"]) as img:
            arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
        # Deterministic per-sample, per-severity seed for reproducible Gaussian noise
        corr = apply_corruption(arr, self.corruption, self.severity, seed=SEED + self.severity * 100000 + idx)
        pil_corr = Image.fromarray((corr * 255.0).round().astype(np.uint8), mode="RGB")
        return self.post_tf(pil_corr), int(row["class_idx"])


@torch.no_grad()
def infer_logits(model: torch.nn.Module, loader: DataLoader, device: torch.device) -> tuple[np.ndarray, np.ndarray]:
    model.eval()
    logits_list: list[np.ndarray] = []
    labels_list: list[np.ndarray] = []
    use_amp = device.type == "cuda"
    for x, y in loader:
        x = x.to(device, non_blocking=True)
        with torch.amp.autocast(device_type=device.type, enabled=use_amp):
            out = model(x)
        logits_list.append(out.float().cpu().numpy())
        labels_list.append(y.numpy())
    return np.vstack(logits_list).astype(np.float32), np.concatenate(labels_list).astype(np.int64)


def export_stress_visual_strip(test_rows: list[dict], test_probs: np.ndarray, test_labels: np.ndarray) -> dict:
    """Pick 1 crisp correctly predicted Urban/Residential or Highway tile and save 3x5 visual strip."""
    preferred_classes = ("Highway", "Residential", "Industrial", "River")
    chosen_idx = 0
    best_conf = -1.0
    for target_cls in preferred_classes:
        cls_id = CLASSES.index(target_cls)
        matches = np.where((test_labels == cls_id) & (test_probs.argmax(axis=1) == cls_id))[0]
        if len(matches) > 0:
            sub = matches[np.argmax(test_probs[matches, cls_id])]
            if float(test_probs[sub, cls_id]) > best_conf:
                best_conf = float(test_probs[sub, cls_id])
                chosen_idx = int(sub)
                break

    row = test_rows[chosen_idx]
    with Image.open(RAW_DIR / row["rel_path"]) as img:
        base = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0

    # Save clean once
    clean_rel = "assets/stress/clean.webp"
    clean_img = Image.fromarray((base * 255.0).round().astype(np.uint8), mode="RGB").resize(
        SAMPLE_EXPORT_SIZE, resample=Image.Resampling.BICUBIC
    )
    clean_img.save(DOCS_STRESS_DIR / "clean.webp", format="WEBP", quality=WEBP_QUALITY)

    images_map: dict[str, list[str]] = {}
    for corr_name in ("fog_haze", "brightness_drop", "gaussian_noise"):
        paths = []
        for sev in STRESS_LEVELS:
            if sev == 0:
                paths.append(clean_rel)
                continue
            c_arr = apply_corruption(base, corr_name, sev, seed=SEED + sev * 100000 + chosen_idx)
            c_img = Image.fromarray((c_arr * 255.0).round().astype(np.uint8), mode="RGB").resize(
                SAMPLE_EXPORT_SIZE, resample=Image.Resampling.BICUBIC
            )
            fname = f"{corr_name}_s{sev}.webp"
            c_img.save(DOCS_STRESS_DIR / fname, format="WEBP", quality=WEBP_QUALITY)
            paths.append(f"assets/stress/{fname}")
        images_map[corr_name] = paths

    return {
        "image_id": row["image_id"],
        "class_name": row["class_name"],
        "clean_confidence": round(float(test_probs[chosen_idx, test_labels[chosen_idx]]), 4),
        "images": images_map,
    }


def run_stress_test(batch_size: int = 128, num_workers: int = 2) -> dict:
    ensure_dirs()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ckpt = torch.load(MODELS_DIR / "resnet18_best.pt", map_location=device, weights_only=True)
    img_size = int(ckpt.get("img_size", IMG_SIZE))

    model = build_resnet18(NUM_CLASSES, pretrained=False).to(device)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()

    cal_npz = np.load(OUTPUTS_DIR / "resnet18_calibrated_probs.npz", allow_pickle=False)
    temperature = float(cal_npz["temperature"][0])
    conf_npz = np.load(OUTPUTS_DIR / "test_conformal_sets.npz", allow_pickle=False)
    q_05 = float(conf_npz["q_hat_0_05"][0])
    q_10 = float(conf_npz["q_hat_0_10"][0])

    test_rows = load_split_rows("test")
    test_probs_clean = cal_npz["test_probs_cal"]
    test_labels_clean = cal_npz["test_labels"]

    # Export clean baseline metrics from existing calibrated test logits (identical to calibration_report)
    clean_metrics = evaluate_classification(test_labels_clean, test_probs_clean, CLASSES)
    clean_c05 = evaluate_conformal(test_labels_clean, test_probs_clean, q_05, CLASSES, 0.05)
    clean_c10 = evaluate_conformal(test_labels_clean, test_probs_clean, q_10, CLASSES, 0.10)
    clean_entry = {
        "severity": 0,
        "param_label": "Clean (baseline)",
        "accuracy": clean_metrics["accuracy"],
        "macro_f1": clean_metrics["macro_f1"],
        "log_loss": clean_metrics["log_loss"],
        "brier_score": clean_metrics["brier_score"],
        "ece": clean_metrics["ece"],
        "conformal_05_coverage": clean_c05["empirical_coverage"],
        "conformal_05_avg_size": clean_c05["avg_set_size"],
        "conformal_10_coverage": clean_c10["empirical_coverage"],
        "conformal_10_avg_size": clean_c10["avg_set_size"],
    }

    t0 = time.perf_counter()
    pin = device.type == "cuda"
    corruptions_report: dict[str, list[dict]] = {}

    param_labels = {
        "fog_haze": lambda s: f"beta={STRESS_PARAMS['fog_haze']['beta'][s]:.2f}, blur={STRESS_PARAMS['fog_haze']['blur_sigma'][s]:.1f}",
        "brightness_drop": lambda s: f"factor={STRESS_PARAMS['brightness_drop']['factor'][s]:.2f}",
        "gaussian_noise": lambda s: f"sigma={STRESS_PARAMS['gaussian_noise']['sigma'][s]:.2f}",
    }

    for corr_name in ("fog_haze", "brightness_drop", "gaussian_noise"):
        print(f"[stress] Evaluating {corr_name} across severities 0..4 ...")
        series = [clean_entry]
        for sev in (1, 2, 3, 4):
            ds = CorruptedTestDataset(test_rows, corr_name, sev, img_size=img_size)
            loader = DataLoader(ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, pin_memory=pin)
            logits, labels = infer_logits(model, loader, device)
            probs = apply_temperature(logits, temperature)
            cls_m = evaluate_classification(labels, probs, CLASSES)
            c05 = evaluate_conformal(labels, probs, q_05, CLASSES, 0.05)
            c10 = evaluate_conformal(labels, probs, q_10, CLASSES, 0.10)
            entry = {
                "severity": sev,
                "param_label": param_labels[corr_name](sev),
                "accuracy": cls_m["accuracy"],
                "macro_f1": cls_m["macro_f1"],
                "log_loss": cls_m["log_loss"],
                "brier_score": cls_m["brier_score"],
                "ece": cls_m["ece"],
                "conformal_05_coverage": c05["empirical_coverage"],
                "conformal_05_avg_size": c05["avg_set_size"],
                "conformal_10_coverage": c10["empirical_coverage"],
                "conformal_10_avg_size": c10["avg_set_size"],
            }
            series.append(entry)
            print(
                f"  s{sev} ({entry['param_label']}): Acc={entry['accuracy']:.4f} | "
                f"F1={entry['macro_f1']:.4f} | ECE={entry['ece']:.4f} | "
                f"Cov95={entry['conformal_05_coverage']:.4f} | AvgSet95={entry['conformal_05_avg_size']:.2f}"
            )
        corruptions_report[corr_name] = series

    visual_strip = export_stress_visual_strip(test_rows, test_probs_clean, test_labels_clean)
    report = {
        "model": "ResNet18 (calibrated, val-fitted T* & q_hat held fixed)",
        "temperature": round(temperature, 6),
        "q_hat_05": round(q_05, 6),
        "q_hat_10": round(q_10, 6),
        "n_test": int(len(test_rows)),
        "levels": STRESS_LEVELS,
        "params": STRESS_PARAMS,
        "runtime_seconds": round(time.perf_counter() - t0, 2),
        "visual_strip": visual_strip,
        "corruptions": corruptions_report,
    }
    out_path = OUTPUTS_DIR / "stress_test_report.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"[stress] Saved {out_path} in {report['runtime_seconds']:.1f}s")
    return report


def main() -> int:
    run_stress_test()
    return 0


if __name__ == "__main__":
    sys.exit(main())
