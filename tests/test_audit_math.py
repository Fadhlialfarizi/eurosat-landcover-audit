"""Unit tests for calibration math, Brier score, ECE, conformal prediction, and stress corruptions."""

from __future__ import annotations

import numpy as np
import pytest

from src.audit_calibration import (
    apply_temperature,
    compute_ece_and_bins,
    fit_temperature,
    multiclass_brier_score,
)
from src.audit_conformal import evaluate_conformal, fit_split_conformal, predict_conformal_sets
from src.audit_stress_test import apply_brightness_drop, apply_fog_haze, apply_gaussian_noise


def test_brier_score_bounds_and_exactness():
    y = np.array([0, 1, 2])
    perfect = np.eye(3)
    worst = np.array([[0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]])
    assert multiclass_brier_score(y, perfect) == pytest.approx(0.0, abs=1e-12)
    assert multiclass_brier_score(y, worst) == pytest.approx(2.0, abs=1e-12)

    probs = np.array([[0.7, 0.2, 0.1], [0.1, 0.8, 0.1], [0.2, 0.2, 0.6]])
    # (0.3^2+0.2^2+0.1^2) = 0.14; (0.1^2+0.2^2+0.1^2) = 0.06; (0.2^2+0.2^2+0.4^2) = 0.24
    expected = (0.14 + 0.06 + 0.24) / 3.0
    assert multiclass_brier_score(y, probs) == pytest.approx(expected, abs=1e-12)


def test_ece_zero_when_perfect_and_bounded():
    y = np.array([0, 1, 2, 0, 1, 2])
    perfect = np.eye(3)[y]
    res = compute_ece_and_bins(y, perfect, n_bins=10)
    assert res["ece"] == pytest.approx(0.0, abs=1e-12)
    assert res["mce"] == pytest.approx(0.0, abs=1e-12)
    assert sum(b["count"] for b in res["bins"]) == len(y)

    rng = np.random.default_rng(123)
    rand_logits = rng.normal(size=(500, 4))
    rand_probs = apply_temperature(rand_logits, 1.0)
    rand_y = rng.integers(0, 4, size=500)
    res2 = compute_ece_and_bins(rand_y, rand_probs, n_bins=15)
    assert 0.0 <= res2["ece"] <= 1.0
    assert 0.0 <= res2["mce"] <= 1.0


def test_temperature_scaling_improves_overconfident_nll():
    rng = np.random.default_rng(42)
    n, k = 1500, 5
    labels = rng.integers(0, k, size=n)
    # Create overconfident logits: true class gets boost, then multiplied by 5.0
    logits = rng.normal(0.0, 1.0, size=(n, k))
    logits[np.arange(n), labels] += 1.6
    logits *= 5.0

    p_before = apply_temperature(logits, 1.0)
    nll_before = float(-np.mean(np.log(np.clip(p_before[np.arange(n), labels], 1e-12, 1.0))))
    t_opt = fit_temperature(logits, labels)
    p_after = apply_temperature(logits, t_opt)
    nll_after = float(-np.mean(np.log(np.clip(p_after[np.arange(n), labels], 1e-12, 1.0))))

    assert t_opt > 1.5
    assert nll_after < nll_before
    assert np.allclose(p_after.sum(axis=1), 1.0, atol=1e-6)


def test_split_conformal_finite_sample_coverage():
    rng = np.random.default_rng(7)
    n_cal, n_test, k = 1000, 1000, 4
    true_probs_cal = rng.dirichlet(np.ones(k) * 0.6, size=n_cal)
    y_cal = np.array([rng.choice(k, p=p) for p in true_probs_cal])
    true_probs_test = rng.dirichlet(np.ones(k) * 0.6, size=n_test)
    y_test = np.array([rng.choice(k, p=p) for p in true_probs_test])

    for alpha in (0.05, 0.10):
        q_hat = fit_split_conformal(true_probs_cal, y_cal, alpha)
        assert 0.0 <= q_hat <= 1.0
        mask = predict_conformal_sets(true_probs_test, q_hat)
        assert mask.shape == (n_test, k)
        report = evaluate_conformal(y_test, true_probs_test, q_hat, [f"C{i}" for i in range(k)], alpha)
        # On exchangeable draws with n=1000, empirical coverage sits closely near 1 - alpha
        assert abs(report["empirical_coverage"] - (1.0 - alpha)) <= 0.04


def test_stress_corruptions_preserve_unit_bounds():
    img = np.linspace(0.0, 1.0, 64 * 64 * 3, dtype=np.float32).reshape(64, 64, 3)
    rng = np.random.default_rng(42)
    for sev in range(5):
        fog = apply_fog_haze(img, sev)
        dark = apply_brightness_drop(img, sev)
        noisy = apply_gaussian_noise(img, sev, rng=rng)
        for out in (fog, dark, noisy):
            assert out.shape == img.shape
            assert np.isfinite(out).all()
            assert float(out.min()) >= 0.0 and float(out.max()) <= 1.0
    assert apply_brightness_drop(img, 4).mean() < apply_brightness_drop(img, 0).mean()
    assert apply_fog_haze(img, 4).std() < apply_fog_haze(img, 0).std()
