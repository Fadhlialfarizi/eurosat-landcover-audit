# EuroSAT Land-Cover Audit

**Statistical Reliability, Calibration, Conformal Uncertainty & Robustness Observatory for Satellite Image Classification**

> Portfolio Project — Muhamad Fadhli Alfarizi (Statistics, Universitas Padjadjaran)  
> Static Observatory: `docs/index.html` (GitHub Pages ready, zero external CDN dependencies, **EN/ID**, default English)  
> Reproducible GPU Notebook: [notebooks/eurosat_landcover_audit_colab.ipynb](notebooks/eurosat_landcover_audit_colab.ipynb)

---

## Executive Summary

Most satellite image classification demos stop at a single test accuracy number. **EuroSAT Land-Cover Audit** treats land-cover classification as a **statistical auditing problem**: verifying dataset integrity, enforcing leakage-free splits, benchmarking interpretable classical features against transfer learning, calibrating probabilities, measuring finite-sample conformal coverage, stress-testing distribution shift, and exposing spatial model focus via Grad-CAM.

Every metric displayed in the web observatory and in this README is generated directly from the real pipeline outputs in `docs/data/*.json` — **zero mock or placeholder numbers**.

---

## Verified Holdout Test Results (`n_test = 4,050`)

All models share the exact same stratified split (`18,900` train / `4,050` val / `4,050` test, `seed=42`). Hyperparameters, ResNet18 checkpoint selection, Temperature Scaling (`T*`), and Split Conformal thresholds (`q̂`) were fitted **strictly on `val`** and evaluated once on the untouched `test` split.

| Model | Family | Val Macro-F1 | Test Acc | Test Macro-F1 | Log-Loss | Brier Score | ECE |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Logistic Regression (77 RGB+GLCM) | Linear Classical | 84.67% | 86.74% | 86.05% | 0.3914 | 0.1943 | 1.66% |
| Random Forest (77 RGB+GLCM) | Tree Ensemble | 85.29% | 86.91% | 86.07% | 0.4198 | 0.2060 | 9.22% |
| LightGBM (77 RGB+GLCM) | Gradient Boosting | 88.13% | 89.26% | 88.73% | 0.3055 | 0.1540 | 2.24% |
| ResNet18 (Raw Logits, `128×128`) | Transfer Learning CNN | 98.76% | 98.79% | 98.74% | 0.0308 | 0.0169 | 0.48% |
| **ResNet18 (Temp Scaled, `T* = 1.2570`)** | **CNN (Calibrated)** | **98.76%** | **98.79%** | **98.74%** | **0.0305** | **0.0164** | **0.45%** |

### Key Statistical Audit Findings

1. **Dataset Validation & Anti-Leakage (`data/splits.csv`)**
   - Validated **27,000 / 27,000** Sentinel-2 RGB tiles (`64×64×3`, 10 classes), **0 invalid files**, **0 duplicate MD5 hashes**.
   - Zero overlap verified across `train` (`18,900`), `val` (`4,050`), and `test` (`4,050`) for `image_id`, `rel_path`, and `md5`.
2. **Temperature Scaling (val-only fit, `T* = 1.256969`)**
   - Test ECE: **`0.4768%` → `0.4497%`** | Test MCE: **`34.24%` → `28.08%`**
   - Test Log-Loss: **`0.03083` → `0.03046`** | Test Brier Score: **`0.01695` → `0.01639`**
3. **Split Conformal Prediction (LAC: `s = 1 - p_y`)**
   - **`α = 0.05` (95% target):** `q̂ = 0.049193` (`p ≥ 0.950807`), empirical test coverage = **`95.23%`**, avg set size = **`0.9531`**, empty/abstained = **`190` (`4.69%`)**, singleton = **`3,860` (`95.31%`)**, multi-set (`|C| > 1`) = **`0` (`0.00%`)**.
   - **`α = 0.10` (90% target):** `q̂ = 0.011358` (`p ≥ 0.988642`), empirical test coverage = **`90.86%`**, avg set size = **`0.9089`**, empty/abstained = **`369` (`9.11%`)**, singleton = **`3,681` (`90.89%`)**, multi-set (`|C| > 1`) = **`0` (`0.00%`)**.
   - *Interpretation:* Because clean test accuracy (`98.79%`) exceeds the target coverage (`95%` and `90%`), LAC sets `q̂ < 0.50`, so ambiguous tiles produce **empty sets (abstention, `|C| = 0`)** rather than multi-class sets (`|C| > 1`).
4. **Top Confusion Pairs (ResNet18, 49 total errors out of 4,050)**
   - `AnnualCrop → PermanentCrop`: **7** (`1.56%` of row)
   - `PermanentCrop → AnnualCrop`: **6** (`1.60%` of row)
   - `PermanentCrop → HerbaceousVegetation`: **5** (`1.33%` of row)
   - `HerbaceousVegetation → PermanentCrop`: **4** (`0.89%` of row)
   - `Pasture → HerbaceousVegetation`: **4** (`1.33%` of row)
5. **Robustness Stress Test (`n_test = 4,050`, val-fitted `T*` & `q̂` held fixed)**
   - **Fog / Haze:** `S0` `98.79%` → `S1` `90.15%` → `S2` `35.73%` → `S3` `13.65%` → **`S4` `11.11%`** (ECE spikes to `88.80%`; Cov95 collapses to `11.11%`).
   - **Brightness Drop:** `S0` `98.79%` → `S1` `94.77%` → `S2` `71.78%` → `S3` `27.70%` → **`S4` `11.56%`** (ECE spikes to `79.01%`; Cov95 collapses to `11.11%`).
   - **Gaussian Noise:** `S0` `98.79%` → `S1` `31.58%` → `S2` `17.88%` → `S3` `19.53%` → **`S4` `13.01%`** (ECE spikes to `69.66%`; Cov95 collapses to `5.33%`).
6. **Top Classical RGB + GLCM Features**
   - LightGBM: `exg_std`, `norm_b_mean`, `glcm_d1_homogeneity`, `glcm_d1_correlation`, `br_ratio_std`.
   - Random Forest: `glcm_d1_correlation`, `glcm_d2_correlation`, `exg_std`, `g_std`, `b_std`.
7. **Grad-CAM & Web Asset Budget**
   - **79 curated samples** exported (all **49 misclassified test tiles** + **30 high-confidence correct anchors**, 3 per class). Of the 49 errors, **46** are flagged as abstained (`|C₉₅| = 0`) by Split Conformal prediction.
   - Total `docs/assets/` size: **`0.487 MB` / `15.00 MB`**.

---

## Repository Structure

```text
eurosat-landcover-audit/
├── data/
│   └── splits.csv                  # Leakage-free stratified split (27,000 rows, MD5 verified)
├── src/
│   ├── config.py                   # Seed, classes, paths, stress parameters, budgets
│   ├── download_and_split.py       # Download EuroSAT RGB, validate 64×64×3, MD5 check, split
│   ├── features_classical.py       # 77 RGB stats + ratios + histograms + GLCM features
│   ├── train_baselines.py          # Logistic Regression, Random Forest, LightGBM
│   ├── train_resnet18.py           # ResNet18 fine-tuning (val-loss selection, AMP)
│   ├── audit_calibration.py        # Brier, ECE, reliability bins, Temperature Scaling
│   ├── audit_conformal.py          # Split Conformal Prediction (LAC, α = 0.05 & 0.10)
│   ├── audit_stress_test.py        # Fog/haze, brightness drop, Gaussian noise (S0–S4)
│   ├── audit_gradcam.py            # Grad-CAM (layer4) + RGBA WebP overlays
│   ├── export_web_data.py          # Schema-validated export to docs/data/*.json
│   └── run_all.py                  # End-to-end orchestrator
├── notebooks/
│   └── eurosat_landcover_audit_colab.ipynb  # Reproducible free Colab T4 GPU notebook
├── docs/                           # Pure static HTML/CSS/JS observatory (GitHub Pages)
│   ├── index.html
│   ├── css/                        # tokens.css, base.css, components.css
│   ├── js/                         # i18n.js, charts.js, matrix.js, gallery.js, app.js
│   ├── data/                       # 5 verified pipeline JSON files
│   └── assets/                     # 0.49 MB WebP sample, Grad-CAM, and stress strip assets
└── tests/
    ├── test_splits.py              # Anti-leakage, stratification, .gitignore checks
    ├── test_audit_math.py          # Calibration, Brier, ECE, Conformal, corruption math
    └── test_web_contracts.py       # JSON schemas, probability sums, asset paths & budget
```

---

## Reproducibility

```bash
# 1. Create virtual environment & install dependencies
python -m venv .venv
.venv/Scripts/activate   # or: source .venv/bin/activate
pip install -r requirements.txt

# 2. Run the full pipeline (downloads ~95 MB EuroSAT RGB into gitignored data/raw/)
python -m src.run_all

# 3. Verify anti-leakage, math, JSON contracts, and asset budget
pytest -v

# 4. Preview the static observatory locally
python -m http.server 4174 --directory docs
```

Training in this repository was executed on **NVIDIA GeForce RTX 3060 Laptop GPU** (`torch 2.6.0+cu124`, `15` epochs, `676.7s`, best epoch `15`). For free cloud execution, open [notebooks/eurosat_landcover_audit_colab.ipynb](notebooks/eurosat_landcover_audit_colab.ipynb) on Google Colab with a **T4 GPU**.

---

## Explicit Validity Limitations & Disclaimer

- **European Domain Only (Not Valid for Indonesia):** EuroSAT (Helber et al., 2019) consists strictly of Sentinel-2 imagery across **European** landscapes. It does **not** generalize without local data collection and re-calibration to Indonesia or tropical ecosystems (rice paddies, oil palm, monsoon cloud/haze, tropical urban morphology).
- **Not for Official Mapping:** Outputs from this repository are strictly for statistical auditing, methodology demonstration, and research portfolio purposes — **never** a substitute for official cadastral, forestry, agrarian, or spatial-planning maps.
- **RGB-Only Input:** Only 3 visible bands (R, G, B at `64×64` px) are used; lacking NIR/SWIR bands restricts spectral discrimination between similar agricultural and herbaceous classes.
- **Synthetic Shift & Exchangeability:** Stress tests approximate degradation mathematically, and Split Conformal guarantees require exchangeable test data — under severe distribution shift (`S2–S4`), both calibration and coverage degrade sharply.

## License

MIT © 2026 Muhamad Fadhli Alfarizi
