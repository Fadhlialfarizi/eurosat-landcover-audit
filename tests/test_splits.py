"""Unit tests for data/splits.csv integrity, stratification, and anti-leakage guarantees."""

from __future__ import annotations

import csv
from collections import Counter
from pathlib import Path

from src.config import CLASSES, EXPECTED_CHANNELS, EXPECTED_IMAGE_SIZE, EXPECTED_SPLIT_COUNTS, EXPECTED_TOTAL_IMAGES, ROOT_DIR, SPLITS_CSV


def _load_rows() -> list[dict]:
    assert SPLITS_CSV.exists(), f"Expected {SPLITS_CSV} to exist."
    with open(SPLITS_CSV, "r", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def test_splits_schema_and_counts():
    rows = _load_rows()
    expected_cols = [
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
    assert list(rows[0].keys()) == expected_cols
    assert len(rows) == EXPECTED_TOTAL_IMAGES

    split_counts = Counter(r["split"] for r in rows)
    assert dict(split_counts) == EXPECTED_SPLIT_COUNTS

    for r in rows:
        assert r["class_name"] in CLASSES
        assert int(r["class_idx"]) == CLASSES.index(r["class_name"])
        assert (int(r["width"]), int(r["height"])) == EXPECTED_IMAGE_SIZE
        assert int(r["channels"]) == EXPECTED_CHANNELS
        assert len(r["md5"]) == 32


def test_splits_stratified_per_class():
    rows = _load_rows()
    for cls_name in CLASSES:
        cls_rows = [r for r in rows if r["class_name"] == cls_name]
        n = len(cls_rows)
        counts = Counter(r["split"] for r in cls_rows)
        # Allow tiny rounding tolerance (±3) in case exact MD5 duplicate groups exist
        assert abs(counts["train"] / n - 0.70) <= 0.015, f"{cls_name} train ratio off: {counts}"
        assert abs(counts["val"] / n - 0.15) <= 0.015, f"{cls_name} val ratio off: {counts}"
        assert abs(counts["test"] / n - 0.15) <= 0.015, f"{cls_name} test ratio off: {counts}"


def test_splits_zero_data_leakage():
    rows = _load_rows()
    for field in ("image_id", "rel_path", "md5"):
        by_split = {s: {r[field] for r in rows if r["split"] == s} for s in ("train", "val", "test")}
        assert not (by_split["train"] & by_split["val"]), f"Leakage in {field} between train and val"
        assert not (by_split["train"] & by_split["test"]), f"Leakage in {field} between train and test"
        assert not (by_split["val"] & by_split["test"]), f"Leakage in {field} between val and test"


def test_gitignore_excludes_raw_data():
    gitignore = Path(ROOT_DIR / ".gitignore").read_text(encoding="utf-8")
    assert "data/raw/" in gitignore
    assert ".venv/" in gitignore
    assert "models/*.pt" in gitignore
