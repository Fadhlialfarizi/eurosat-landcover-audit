"""Download, validate, and create a leakage-free stratified split for EuroSAT RGB.

Usage:
    python -m src.download_and_split --download-only
    python -m src.download_and_split --validate-and-split
    python -m src.download_and_split  # both steps
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image
from sklearn.model_selection import StratifiedShuffleSplit

from src.config import (
    CLASS_TO_IDX,
    CLASSES,
    EUROSAT_URLS,
    EUROSAT_ZIP_PATH,
    EXPECTED_CHANNELS,
    EXPECTED_IMAGE_SIZE,
    EXPECTED_SPLIT_COUNTS,
    EXPECTED_TOTAL_IMAGES,
    OUTPUTS_DIR,
    RAW_DIR,
    SEED,
    SPLITS_CSV,
    ensure_dirs,
)


def find_dataset_root(raw_dir: Path) -> Path | None:
    """Locate the directory inside data/raw/ containing all 10 EuroSAT class folders."""
    candidates = [raw_dir, raw_dir / "EuroSAT_RGB", raw_dir / "2750", raw_dir / "EuroSAT"]
    for cand in candidates:
        if cand.is_dir() and all((cand / cls_name).is_dir() for cls_name in CLASSES):
            return cand
    # Fallback shallow search
    for p in raw_dir.rglob("AnnualCrop"):
        parent = p.parent
        if all((parent / cls_name).is_dir() for cls_name in CLASSES):
            return parent
    return None


def download_eurosat(force: bool = False) -> tuple[Path, str]:
    """Download and extract the official EuroSAT RGB archive into data/raw/."""
    ensure_dirs()
    existing_root = find_dataset_root(RAW_DIR)
    if existing_root is not None and not force:
        print(f"[download] Dataset already extracted at {existing_root}")
        return existing_root, "already_present"

    used_url = ""
    if not EUROSAT_ZIP_PATH.exists() or force:
        last_err: Exception | None = None
        for url in EUROSAT_URLS:
            try:
                print(f"[download] Fetching {url} -> {EUROSAT_ZIP_PATH}")
                req = urllib.request.Request(url, headers={"User-Agent": "eurosat-landcover-audit/1.0"})
                with urllib.request.urlopen(req, timeout=120) as resp, open(EUROSAT_ZIP_PATH, "wb") as out:
                    total = int(resp.headers.get("Content-Length", "0") or 0)
                    downloaded = 0
                    last_pct = -1
                    while True:
                        chunk = resp.read(1024 * 256)
                        if not chunk:
                            break
                        out.write(chunk)
                        downloaded += len(chunk)
                        if total > 0:
                            pct = int(downloaded * 100 / total)
                            if pct >= last_pct + 10 or pct == 100:
                                print(f"  {pct:3d}% ({downloaded / 1e6:.1f} / {total / 1e6:.1f} MB)")
                                last_pct = pct
                used_url = url
                break
            except Exception as exc:
                last_err = exc
                print(f"[download] Failed from {url}: {exc}")
                if EUROSAT_ZIP_PATH.exists():
                    EUROSAT_ZIP_PATH.unlink()
        if not used_url:
            raise RuntimeError(f"All EuroSAT download URLs failed. Last error: {last_err}")
    else:
        print(f"[download] Reusing existing zip archive: {EUROSAT_ZIP_PATH}")
        used_url = "cached_zip"

    print(f"[download] Extracting {EUROSAT_ZIP_PATH} into {RAW_DIR} ...")
    with zipfile.ZipFile(EUROSAT_ZIP_PATH, "r") as zf:
        zf.extractall(RAW_DIR)

    dataset_root = find_dataset_root(RAW_DIR)
    if dataset_root is None:
        raise RuntimeError(f"Extracted archive at {RAW_DIR} does not contain expected 10 EuroSAT classes.")
    print(f"[download] Extracted dataset root: {dataset_root}")
    return dataset_root, used_url


def compute_md5(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def assign_group_aware_splits(
    records: list[dict],
    seed: int = SEED,
) -> dict[str, str]:
    """Assign train/val/test preserving exact 70/15/15 per class and keeping identical MD5 together."""
    md5_groups: dict[str, list[dict]] = defaultdict(list)
    for rec in records:
        md5_groups[rec["md5"]].append(rec)

    dup_groups = {k: v for k, v in md5_groups.items() if len(v) > 1}
    print(f"[split] Found {len(dup_groups)} duplicate MD5 hash group(s) across {sum(len(v) for v in dup_groups.values())} file(s).")

    if not dup_groups:
        # Clean case: pure stratified shuffle split (70 / 15 / 15)
        y = np.array([rec["class_idx"] for rec in records])
        idxs = np.arange(len(records))

        sss1 = StratifiedShuffleSplit(n_splits=1, test_size=0.30, random_state=seed)
        train_pos, temp_pos = next(sss1.split(idxs, y))

        temp_y = y[temp_pos]
        sss2 = StratifiedShuffleSplit(n_splits=1, test_size=0.50, random_state=seed)
        val_rel, test_rel = next(sss2.split(temp_pos, temp_y))
        val_pos = temp_pos[val_rel]
        test_pos = temp_pos[test_rel]

        mapping: dict[str, str] = {}
        for p in train_pos:
            mapping[records[p]["image_id"]] = "train"
        for p in val_pos:
            mapping[records[p]["image_id"]] = "val"
        for p in test_pos:
            mapping[records[p]["image_id"]] = "test"
        return mapping

    # Duplicate-safe greedy allocation per class so identical MD5 hashes NEVER cross splits
    rng = np.random.default_rng(seed)
    target_class_counts: dict[str, Counter[str]] = {
        "train": Counter(),
        "val": Counter(),
        "test": Counter(),
    }
    class_totals = Counter(rec["class_name"] for rec in records)
    for cls_name, n in class_totals.items():
        n_train = round(n * 0.70)
        n_val = round(n * 0.15)
        n_test = n - n_train - n_val
        target_class_counts["train"][cls_name] = n_train
        target_class_counts["val"][cls_name] = n_val
        target_class_counts["test"][cls_name] = n_test

    current_counts: dict[str, Counter[str]] = {
        "train": Counter(),
        "val": Counter(),
        "test": Counter(),
    }
    group_items = list(md5_groups.items())
    # Shuffle deterministically first, then sort largest groups first so dup groups fit cleanly
    perm = rng.permutation(len(group_items))
    group_items = [group_items[i] for i in perm]
    group_items.sort(key=lambda kv: -len(kv[1]))

    mapping = {}
    splits_order = ("train", "val", "test")
    for _md5, members in group_items:
        cls_counter = Counter(m["class_name"] for m in members)
        # Pick split with largest remaining normalized capacity (all multi-member groups fit together)
        best_split = max(
            splits_order,
            key=lambda s: (
                sum(target_class_counts[s][c] - current_counts[s][c] >= cnt for c, cnt in cls_counter.items()),
                min((target_class_counts[s][c] - current_counts[s][c]) / max(1, target_class_counts[s][c]) for c in cls_counter),
                sum(target_class_counts[s][c] - current_counts[s][c] for c in cls_counter),
            ),
        )
        for m in members:
            mapping[m["image_id"]] = best_split
            current_counts[best_split][m["class_name"]] += 1

    return mapping


def validate_and_split(source_url: str = "official_eurosat_rgb") -> dict:
    """Validate every image on disk and write deterministic leakage-free data/splits.csv."""
    ensure_dirs()
    dataset_root = find_dataset_root(RAW_DIR)
    if dataset_root is None:
        raise FileNotFoundError(
            f"EuroSAT RGB dataset not found in {RAW_DIR}. Run with --download-only first."
        )

    print(f"[validate] Scanning images under {dataset_root} ...")
    records: list[dict] = []
    invalid_files: list[dict] = []

    for cls_name in CLASSES:
        cls_dir = dataset_root / cls_name
        files = sorted(p for p in cls_dir.iterdir() if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png"})
        for fp in files:
            try:
                with Image.open(fp) as img:
                    img.load()
                    width, height = img.size
                    mode = img.mode
                    channels = len(img.getbands())
                if (width, height) != EXPECTED_IMAGE_SIZE or mode != "RGB" or channels != EXPECTED_CHANNELS:
                    invalid_files.append({
                        "path": str(fp),
                        "reason": f"size={width}x{height}, mode={mode}, channels={channels}",
                    })
                    continue
                md5 = compute_md5(fp)
                rel_path = fp.relative_to(RAW_DIR).as_posix()
                records.append({
                    "image_id": fp.stem,
                    "rel_path": rel_path,
                    "class_name": cls_name,
                    "class_idx": CLASS_TO_IDX[cls_name],
                    "width": width,
                    "height": height,
                    "channels": channels,
                    "md5": md5,
                })
            except Exception as exc:
                invalid_files.append({"path": str(fp), "reason": str(exc)})

    print(f"[validate] Valid images: {len(records)} | Invalid images: {len(invalid_files)}")
    if invalid_files:
        raise RuntimeError(f"Found {len(invalid_files)} invalid images! First: {invalid_files[:3]}")
    if len(records) != EXPECTED_TOTAL_IMAGES:
        raise RuntimeError(f"Expected {EXPECTED_TOTAL_IMAGES} images, found {len(records)}")

    # Ensure unique image_id and rel_path
    assert len({r["image_id"] for r in records}) == len(records), "Duplicate image_id found!"
    assert len({r["rel_path"] for r in records}) == len(records), "Duplicate rel_path found!"

    # Count cross-class duplicate MD5 hashes (informational audit metric)
    md5_classes: dict[str, set[str]] = defaultdict(set)
    md5_counts: Counter[str] = Counter()
    for r in records:
        md5_classes[r["md5"]].add(r["class_name"])
        md5_counts[r["md5"]] += 1
    dup_hashes = sum(1 for c in md5_counts.values() if c > 1)
    dup_files = sum(c for c in md5_counts.values() if c > 1)
    cross_class_dups = sum(1 for cs in md5_classes.values() if len(cs) > 1)

    split_map = assign_group_aware_splits(records, seed=SEED)
    for r in records:
        r["split"] = split_map[r["image_id"]]

    # Verify zero MD5 / rel_path / image_id overlap across splits
    split_md5s = {s: {r["md5"] for r in records if r["split"] == s} for s in ("train", "val", "test")}
    assert not (split_md5s["train"] & split_md5s["val"]), "MD5 leakage between train and val!"
    assert not (split_md5s["train"] & split_md5s["test"]), "MD5 leakage between train and test!"
    assert not (split_md5s["val"] & split_md5s["test"]), "MD5 leakage between val and test!"

    split_counts = Counter(r["split"] for r in records)
    class_by_split: dict[str, dict[str, int]] = {
        cls_name: {"train": 0, "val": 0, "test": 0, "total": 0} for cls_name in CLASSES
    }
    for r in records:
        class_by_split[r["class_name"]][r["split"]] += 1
        class_by_split[r["class_name"]]["total"] += 1

    # Write deterministic CSV sorted by split order then image_id
    records.sort(key=lambda r: ({"train": 0, "val": 1, "test": 2}[r["split"]], r["class_idx"], r["image_id"]))
    fieldnames = [
        "image_id",
        "rel_path",
        "class_name",
        "class_idx",
        "split",
        "width",
        "height",
        "channels",
        "md5",
    ]
    with open(SPLITS_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(records)

    summary = {
        "dataset_name": "EuroSAT RGB (Sentinel-2)",
        "geographic_domain": "Europe (34 European countries, Helber et al. 2019)",
        "source_url": source_url if source_url.startswith("http") else EUROSAT_URLS[0],
        "dataset_root_rel": dataset_root.relative_to(RAW_DIR).as_posix(),
        "total_images": len(records),
        "invalid_images": len(invalid_files),
        "image_size": list(EXPECTED_IMAGE_SIZE),
        "channels": EXPECTED_CHANNELS,
        "num_classes": len(CLASSES),
        "classes": CLASSES,
        "seed": SEED,
        "split_strategy": "stratified_group_md5_70_15_15" if dup_hashes > 0 else "stratified_70_15_15",
        "split_counts": dict(split_counts),
        "expected_split_counts": EXPECTED_SPLIT_COUNTS,
        "duplicate_md5_groups": dup_hashes,
        "duplicate_md5_files": dup_files,
        "cross_class_duplicate_hashes": cross_class_dups,
        "leakage_checks": {
            "image_id_disjoint": True,
            "rel_path_disjoint": True,
            "md5_disjoint": True,
        },
        "class_distribution": class_by_split,
    }
    summary_path = OUTPUTS_DIR / "dataset_summary.json"
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(f"[split] Split counts: {dict(split_counts)}")
    print(f"[split] Wrote {SPLITS_CSV} ({len(records)} rows) and {summary_path}")
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Download, validate, and split EuroSAT RGB.")
    parser.add_argument("--download-only", action="store_true")
    parser.add_argument("--validate-and-split", action="store_true")
    parser.add_argument("--force-download", action="store_true")
    args = parser.parse_args()

    used_url = "official_eurosat_rgb"
    if not args.validate_and_split:
        _root, used_url = download_eurosat(force=args.force_download)
    if not args.download_only:
        validate_and_split(source_url=used_url)
    return 0


if __name__ == "__main__":
    sys.exit(main())
