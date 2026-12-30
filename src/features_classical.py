"""Classical RGB statistical + color histogram + GLCM texture feature extraction."""

from __future__ import annotations

import argparse
import csv
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.stats import skew
from skimage.feature import graycomatrix, graycoprops

from src.config import OUTPUTS_DIR, RAW_DIR, SPLITS_CSV, ensure_dirs

GLCM_LEVELS = 32
GLCM_DISTANCES = [1, 2]
GLCM_ANGLES = [0.0, np.pi / 4.0, np.pi / 2.0, 3.0 * np.pi / 4.0]
GLCM_PROPS = ["contrast", "dissimilarity", "homogeneity", "energy", "correlation", "ASM"]
QUANTILES = [0.10, 0.25, 0.50, 0.75, 0.90]
HIST_BINS = 8


def build_feature_names() -> list[str]:
    names: list[str] = []
    # RGB per-channel stats (3 * 10 = 30)
    for ch in ("r", "g", "b"):
        names.extend([f"{ch}_mean", f"{ch}_std", f"{ch}_min", f"{ch}_max", f"{ch}_skew"])
        for q in QUANTILES:
            names.append(f"{ch}_q{int(q * 100):02d}")
    # Chromaticity & spectral RGB ratios (9)
    names.extend([
        "norm_r_mean",
        "norm_g_mean",
        "norm_b_mean",
        "exg_mean",
        "exg_std",
        "gr_ratio_mean",
        "gr_ratio_std",
        "br_ratio_mean",
        "br_ratio_std",
    ])
    # Color histograms (3 * 8 = 24)
    for ch in ("r", "g", "b"):
        for b in range(HIST_BINS):
            names.append(f"{ch}_hist_{b}")
    # Grayscale summary (2)
    names.extend(["gray_mean", "gray_std"])
    # GLCM texture features (2 distances * 6 props = 12)
    for d in GLCM_DISTANCES:
        for prop in GLCM_PROPS:
            names.append(f"glcm_d{d}_{prop}")
    return names


def extract_single_image_features(img_path: str) -> np.ndarray:
    """Extract deterministic 77-dim RGB statistics + histogram + GLCM texture vector."""
    with Image.open(img_path) as img:
        arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0

    feats: list[float] = []
    # Per-channel summary statistics
    for c in range(3):
        ch = arr[:, :, c].ravel()
        std_val = float(np.std(ch))
        sk_val = float(skew(ch)) if std_val > 1e-8 else 0.0
        if not np.isfinite(sk_val):
            sk_val = 0.0
        qs = np.quantile(ch, QUANTILES)
        feats.extend([
            float(np.mean(ch)),
            std_val,
            float(np.min(ch)),
            float(np.max(ch)),
            sk_val,
        ])
        feats.extend(float(v) for v in qs)

    # Chromaticity & vegetation/water RGB ratios
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    eps = 1e-6
    rgb_sum = r + g + b + eps
    feats.extend([
        float(np.mean(r / rgb_sum)),
        float(np.mean(g / rgb_sum)),
        float(np.mean(b / rgb_sum)),
    ])
    exg = 2.0 * g - r - b
    gr_ratio = (g - r) / (g + r + eps)
    br_ratio = (b - r) / (b + r + eps)
    feats.extend([
        float(np.mean(exg)),
        float(np.std(exg)),
        float(np.mean(gr_ratio)),
        float(np.std(gr_ratio)),
        float(np.mean(br_ratio)),
        float(np.std(br_ratio)),
    ])

    # Normalized 8-bin histograms per channel
    for c in range(3):
        hist, _ = np.histogram(arr[:, :, c], bins=HIST_BINS, range=(0.0, 1.0))
        hist = hist.astype(np.float32) / max(1.0, float(hist.sum()))
        feats.extend(float(v) for v in hist)

    # Luminance & GLCM texture
    gray = 0.299 * r + 0.587 * g + 0.114 * b
    feats.extend([float(np.mean(gray)), float(np.std(gray))])
    gray_q = np.clip((gray * (GLCM_LEVELS - 1)).round(), 0, GLCM_LEVELS - 1).astype(np.uint8)
    glcm = graycomatrix(
        gray_q,
        distances=GLCM_DISTANCES,
        angles=GLCM_ANGLES,
        levels=GLCM_LEVELS,
        symmetric=True,
        normed=True,
    )
    for d_idx in range(len(GLCM_DISTANCES)):
        for prop in GLCM_PROPS:
            vals = graycoprops(glcm, prop)[d_idx]
            feats.append(float(np.mean(vals)))

    return np.asarray(feats, dtype=np.float32)


def _worker_batch(paths: list[str]) -> np.ndarray:
    return np.vstack([extract_single_image_features(p) for p in paths])


def extract_all_features(workers: int | None = None, force: bool = False) -> Path:
    ensure_dirs()
    out_path = OUTPUTS_DIR / "classical_features.npz"
    if out_path.exists() and not force:
        print(f"[features] Cached feature matrix already exists at {out_path}")
        return out_path

    if not SPLITS_CSV.exists():
        raise FileNotFoundError(f"Missing {SPLITS_CSV}. Run download_and_split first.")

    rows: list[dict] = []
    with open(SPLITS_CSV, "r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            rows.append(row)

    paths = [str(RAW_DIR / r["rel_path"]) for r in rows]
    image_ids = np.array([r["image_id"] for r in rows])
    labels = np.array([int(r["class_idx"]) for r in rows], dtype=np.int64)
    splits = np.array([r["split"] for r in rows])
    feature_names = np.array(build_feature_names())

    n_workers = workers if workers is not None else max(1, min(8, (os.cpu_count() or 2) - 1))
    print(f"[features] Extracting {len(feature_names)} RGB+GLCM features for {len(paths)} images using {n_workers} worker(s)...")
    t0 = time.perf_counter()

    if n_workers <= 1:
        X = _worker_batch(paths)
    else:
        chunk_size = max(1, (len(paths) + n_workers * 4 - 1) // (n_workers * 4))
        chunks = [paths[i : i + chunk_size] for i in range(0, len(paths), chunk_size)]
        results: list[np.ndarray] = []
        with ProcessPoolExecutor(max_workers=n_workers) as pool:
            for idx, batch_X in enumerate(pool.map(_worker_batch, chunks), start=1):
                results.append(batch_X)
                if idx % 8 == 0 or idx == len(chunks):
                    done = sum(len(b) for b in results)
                    print(f"  {done:5d}/{len(paths)} ({time.perf_counter() - t0:.1f}s)")
        X = np.vstack(results)

    assert np.isfinite(X).all(), "Non-finite value found in extracted classical features!"
    assert X.shape == (len(rows), len(feature_names))

    np.savez_compressed(
        out_path,
        X=X,
        y=labels,
        splits=splits,
        image_ids=image_ids,
        feature_names=feature_names,
    )
    print(f"[features] Saved {out_path} with shape {X.shape} in {time.perf_counter() - t0:.1f}s")
    return out_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract classical RGB + GLCM features.")
    parser.add_argument("--workers", type=int, default=None)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    extract_all_features(workers=args.workers, force=args.force)
    return 0


if __name__ == "__main__":
    sys.exit(main())
