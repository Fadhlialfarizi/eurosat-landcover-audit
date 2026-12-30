"""Contract tests verifying exported docs/data/*.json schemas, probabilities, and asset budget."""

from __future__ import annotations

import json
import math
from pathlib import Path

from src.config import CLASSES, DOCS_ASSETS_DIR, DOCS_DATA_DIR, DOCS_DIR, MAX_WEB_ASSETS_MB


def _load(name: str) -> dict:
    p = DOCS_DATA_DIR / name
    assert p.exists(), f"Missing exported web JSON: {p}"
    text = p.read_text(encoding="utf-8")
    assert "NaN" not in text and "Infinity" not in text, f"Non-finite token found in {name}"
    return json.loads(text)


def _assert_prob_range(val: float, label: str) -> None:
    assert isinstance(val, (int, float)) and math.isfinite(val), f"{label} not finite: {val}"
    assert 0.0 <= val <= 1.0, f"{label} out of [0,1]: {val}"


def test_summary_contract():
    data = _load("summary.json")
    assert data["dataset"]["total_images"] == 27000
    assert data["dataset"]["num_classes"] == 10
    assert data["dataset"]["classes"] == CLASSES
    assert data["dataset"]["split_counts"] == {"train": 18900, "val": 4050, "test": 4050}
    assert all(data["dataset"]["leakage_checks"].values())
    assert len(data["models"]) == 5
    for m in data["models"]:
        _assert_prob_range(m["test_accuracy"], f"{m['key']}.test_accuracy")
        _assert_prob_range(m["test_macro_f1"], f"{m['key']}.test_macro_f1")
        _assert_prob_range(m["test_ece"], f"{m['key']}.test_ece")
        assert 0.0 <= m["test_brier_score"] <= 2.0
        assert m["test_log_loss"] >= 0.0


def test_confusion_matrix_contract():
    data = _load("confusion_matrix.json")
    assert data["classes"] == CLASSES
    test_total = data["test_total"]
    assert test_total == 4050
    for key, info in data["models"].items():
        cm = info["matrix"]
        assert len(cm) == 10 and all(len(row) == 10 for row in cm), f"Bad CM shape for {key}"
        assert all(isinstance(v, int) and v >= 0 for row in cm for v in row)
        assert sum(sum(row) for row in cm) == test_total, f"CM sum mismatch for {key}"


def test_calibration_and_conformal_contract():
    data = _load("calibration_conformal.json")
    cal = data["calibration"]
    assert cal["temperature"] > 0.0
    for section in ("test_before", "test_after"):
        sec = cal[section]
        _assert_prob_range(sec["ece"], f"{section}.ece")
        _assert_prob_range(sec["mce"], f"{section}.mce")
        assert 0.0 <= sec["brier_score"] <= 2.0
        assert sum(b["count"] for b in sec["reliability_bins"]) == 4050

    conf = data["conformal"]
    for alpha_key in ("0.05", "0.10"):
        a = conf["alphas"][alpha_key]
        _assert_prob_range(a["q_hat"], f"conformal[{alpha_key}].q_hat")
        _assert_prob_range(a["empirical_coverage"], f"conformal[{alpha_key}].empirical_coverage")
        assert 0.0 <= a["avg_set_size"] <= 10.0
        assert len(a["per_class"]) == 10
        assert sum(a["set_size_histogram"].values()) == 4050


def test_stress_test_contract_and_images():
    data = _load("stress_test.json")
    assert data["n_test"] == 4050
    for corr in ("fog_haze", "brightness_drop", "gaussian_noise"):
        series = data["corruptions"][corr]
        assert len(series) == 5
        assert [pt["severity"] for pt in series] == [0, 1, 2, 3, 4]
        for pt in series:
            _assert_prob_range(pt["accuracy"], f"{corr}[s{pt['severity']}].accuracy")
            _assert_prob_range(pt["macro_f1"], f"{corr}[s{pt['severity']}].macro_f1")
            _assert_prob_range(pt["ece"], f"{corr}[s{pt['severity']}].ece")
            _assert_prob_range(pt["conformal_05_coverage"], f"{corr}[s{pt['severity']}].cov05")
        imgs = data["visual_strip"]["images"][corr]
        assert len(imgs) == 5
        for rel in imgs:
            assert (DOCS_DIR / rel).exists(), f"Missing stress asset: {rel}"


def test_samples_probabilities_and_assets_budget():
    data = _load("samples.json")
    assert data["exported_count"] == len(data["samples"])
    assert data["exported_count"] >= 30
    for s in data["samples"]:
        probs = s["probs"]
        assert len(probs) == 10
        for v in probs:
            _assert_prob_range(v, f"{s['image_id']}.prob")
        assert abs(sum(probs) - 1.0) <= 1e-3, f"Probabilities do not sum to 1 for {s['image_id']}: {sum(probs)}"
        assert (DOCS_DIR / s["orig_url"]).exists(), f"Missing orig image {s['orig_url']}"
        assert (DOCS_DIR / s["cam_url"]).exists(), f"Missing cam image {s['cam_url']}"

    total_bytes = sum(p.stat().st_size for p in Path(DOCS_ASSETS_DIR).rglob("*") if p.is_file())
    total_mb = total_bytes / (1024 * 1024)
    assert total_mb <= MAX_WEB_ASSETS_MB, f"docs/assets exceeds budget: {total_mb:.2f} MB > {MAX_WEB_ASSETS_MB} MB"
