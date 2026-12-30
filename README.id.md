# EuroSAT Land-Cover Audit

**Observatorium Audit Statistika, Kalibrasi, Ketidakpastian Konformal & Ketahanan untuk Klasifikasi Citra Satelit**

> Proyek Portofolio — Muhamad Fadhli Alfarizi (Statistika, Universitas Padjadjaran)  
> Observatorium Statis: `docs/index.html` (siap GitHub Pages, tanpa CDN eksternal, **EN/ID**, default English)  
> Notebook Colab GPU: [notebooks/eurosat_landcover_audit_colab.ipynb](notebooks/eurosat_landcover_audit_colab.ipynb)

---

## Ringkasan Eksekutif

Sebagian besar demo klasifikasi citra satelit berhenti pada satu angka akurasi. **EuroSAT Land-Cover Audit** memperlakukan klasifikasi tutupan lahan sebagai **masalah audit statistika**: memvalidasi seluruh citra, menjamin split bebas kebocoran (*data leakage*), membandingkan fitur klasik yang dapat diinterpretasi melawan *transfer learning*, mengkalibrasi probabilitas, mengukur *coverage* Split Conformal, melakukan *stress test* pergeseran distribusi, dan memeriksa fokus spasial model lewat Grad-CAM.

Seluruh angka di web observatorium maupun dokumen ini berasal langsung dari output pipeline nyata di `docs/data/*.json` — **nol angka karangan atau data tiruan**.

---

## Hasil Evaluasi Test Holdout Terverifikasi (`n_test = 4.050`)

Seluruh model menggunakan split terstratifikasi identik (`18.900` train / `4.050` val / `4.050` test, `seed=42`). Hyperparameter, pemilihan checkpoint terbaik ResNet18, Temperature Scaling (`T*`), dan ambang Split Conformal (`q̂`) dihitung **khusus pada `val`** dan dievaluasi satu kali pada `test`.

| Model | Keluarga | Val Macro-F1 | Test Acc | Test Macro-F1 | Log-Loss | Brier Score | ECE |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Logistic Regression (77 RGB+GLCM) | Klasik Linear | 84,67% | 86,74% | 86,05% | 0,3914 | 0,1943 | 1,66% |
| Random Forest (77 RGB+GLCM) | Tree Ensemble | 85,29% | 86,91% | 86,07% | 0,4198 | 0,2060 | 9,22% |
| LightGBM (77 RGB+GLCM) | Gradient Boosting | 88,13% | 89,26% | 88,73% | 0,3055 | 0,1540 | 2,24% |
| ResNet18 (Raw Logits, `128×128`) | Transfer Learning CNN | 98,76% | 98,79% | 98,74% | 0,0308 | 0,0169 | 0,48% |
| **ResNet18 (Temp Scaled, `T* = 1,2570`)** | **CNN (Terkalibrasi)** | **98,76%** | **98,79%** | **98,74%** | **0,0305** | **0,0164** | **0,45%** |

### Temuan Audit Utama

1. **Validasi Dataset & Anti-Leakage (`data/splits.csv`):** **27.000 / 27.000** citra Sentinel-2 RGB valid (`64×64×3`, 10 kelas), **0 rusak**, **0 duplikat MD5**, nol tumpang tindih antar `train`/`val`/`test`.
2. **Temperature Scaling (`T* = 1,256969`, fit di `val`):** ECE test turun **`0,4768%` → `0,4497%`**, MCE **`34,24%` → `28,08%`**, Log-Loss **`0,03083` → `0,03046`**, Brier **`0,01695` → `0,01639`**.
3. **Split Conformal Prediction (LAC `s = 1 - p_y`):**
   - `α = 0,05` (target 95%): `q̂ = 0,049193` (`p ≥ 0,950807`), *coverage* empiris **`95,23%`**, rata-rata `|C| = 0,9531`, himpunan kosong/abstain **`190` (`4,69%`)**, singleton **`3.860` (`95,31%`)**, multi-set `|C| > 1` **`0`**.
   - `α = 0,10` (target 90%): `q̂ = 0,011358` (`p ≥ 0,988642`), *coverage* empiris **`90,86%`**, rata-rata `|C| = 0,9089`, kosong **`369` (`9,11%`)**, singleton **`3.681` (`90,89%`)**, multi-set **`0`**.
   - *Catatan statistik:* Karena akurasi bersih (`98,79%`) melebihi target *coverage* (`95%` & `90%`), LAC menghasilkan `q̂ < 0,50`, sehingga citra yang meragukan ditandai sebagai **himpunan kosong / abstain (`|C| = 0`)**.
4. **Pasangan Salah Prediksi Tersering (ResNet18, 49 error dari 4.050 citra):** `AnnualCrop → PermanentCrop` (7), `PermanentCrop → AnnualCrop` (6), `PermanentCrop → HerbaceousVegetation` (5), `HerbaceousVegetation → PermanentCrop` (4), `Pasture → HerbaceousVegetation` (4).
5. **Stress Test Ketahanan (`n_test = 4.050`, `T*` & `q̂` tetap):**
   - **Kabut / Haze:** `S0` `98,79%` → `S1` `90,15%` → `S2` `35,73%` → `S3` `13,65%` → **`S4` `11,11%`**.
   - **Penurunan Kecerahan:** `S0` `98,79%` → `S1` `94,77%` → `S2` `71,78%` → `S3` `27,70%` → **`S4` `11,56%`**.
   - **Noise Gaussian:** `S0` `98,79%` → `S1` `31,58%` → `S2` `17,88%` → `S3` `19,53%` → **`S4` `13,01%`**.
6. **Aset Web & Grad-CAM:** **79 sampel terkurasi** (seluruh **49 citra salah prediksi** + **30 jangkar benar**, 3 per kelas). Total ukuran `docs/assets/`: **`0,487 MB` / `15,00 MB`**.

---

## Reproduksi

```bash
python -m venv .venv
.venv/Scripts/activate
pip install -r requirements.txt
python -m src.run_all
pytest -v
python -m http.server 4174 --directory docs
```

---

## Batasan Validitas & Disclaimer

- **Khusus Lanskap Eropa (Tidak Valid untuk Indonesia):** EuroSAT (Helber dkk., 2019) hanya mencakup citra Sentinel-2 dari **Eropa**. Model ini **tidak boleh** diklaim valid untuk Indonesia atau wilayah tropis tanpa pengumpulan data dan kalibrasi ulang lokal.
- **Bukan untuk Pemetaan Resmi:** Proyek ini adalah studi audit statistika dan portofolio riset — bukan pengganti peta resmi kadastral, kehutanan, agraria, atau tata ruang.

## Lisensi

MIT © 2026 Muhamad Fadhli Alfarizi
