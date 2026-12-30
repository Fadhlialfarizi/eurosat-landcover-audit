// Main application bootstrapper for EuroSAT Land-Cover Audit Observatory

import {
  renderConformalCharts,
  renderPerClassChart,
  renderReliabilityChart,
  renderStressChart,
} from './charts.js';
import { createGalleryController } from './gallery.js';
import { I18N, classLabel, t } from './i18n.js';
import { createConfusionMatrixController } from './matrix.js';

let lang = document.documentElement.getAttribute('lang') === 'id' ? 'id' : 'en';
let theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';

let state = {
  summary: null,
  cm: null,
  calConf: null,
  stress: null,
  samples: null,
  perClassModel: 'resnet18_calibrated',
  relMode: 'both',
  confAlpha: '0.05',
  stressMetric: 'accuracy',
  stressCorr: 'fog_haze',
};

let cmCtrl = null;
let galleryCtrl = null;

function applyTheme(next) {
  theme = next;
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-icon-sun').toggleAttribute('hidden', theme !== 'dark');
  document.getElementById('theme-icon-moon').toggleAttribute('hidden', theme === 'dark');
  try {
    localStorage.setItem('eurosat-audit-theme', theme);
  } catch (_) {}
}

function applyStaticI18n() {
  document.documentElement.setAttribute('lang', lang);
  document.getElementById('lang-toggle').textContent = lang === 'en' ? 'ID' : 'EN';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (I18N[lang][key]) el.textContent = I18N[lang][key];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (I18N[lang][key]) el.setAttribute('placeholder', I18N[lang][key]);
  });
}

function fmtPct(v, digits = 2) {
  return `${(v * 100).toFixed(digits)}%`;
}

function renderOverview() {
  const { summary } = state;
  const ds = summary.dataset;
  const hl = summary.highlights;
  const cnn = summary.models.find((m) => m.key === 'resnet18_calibrated');
  const bestBase = summary.models.find((m) => m.key === hl.best_baseline_key);

  document.getElementById('hero-meta-strip').innerHTML = `
    <span>${ds.total_images.toLocaleString()} tiles · 64×64 RGB</span>
    <span>Split ${ds.split_counts.train.toLocaleString()} / ${ds.split_counts.val.toLocaleString()} / ${ds.split_counts.test.toLocaleString()}</span>
    <span>seed=${ds.seed}</span>
    <span>assets ${summary.assets_budget.total_mb.toFixed(2)} / ${summary.assets_budget.max_mb.toFixed(0)} MB</span>
  `;

  const gainPp = (cnn.test_accuracy - bestBase.test_accuracy) * 100;
  document.getElementById('kpi-strip').innerHTML = `
    <div class="kpi-cell">
      <div class="kpi-label">${t(lang, 'kpi_cnn_acc')}</div>
      <div class="kpi-value accent tabular">${fmtPct(cnn.test_accuracy)}</div>
      <div class="kpi-sub">F1 ${fmtPct(cnn.test_macro_f1)} · +${gainPp.toFixed(1)} pp vs ${bestBase.label.split(' ')[0]}</div>
    </div>
    <div class="kpi-cell">
      <div class="kpi-label">${t(lang, 'kpi_ece')}</div>
      <div class="kpi-value tabular">${fmtPct(hl.ece_after)}</div>
      <div class="kpi-sub">T* = ${hl.temperature.toFixed(3)} · raw ${fmtPct(hl.ece_before)}</div>
    </div>
    <div class="kpi-cell">
      <div class="kpi-label">${t(lang, 'kpi_conf')}</div>
      <div class="kpi-value amber tabular">${fmtPct(hl.conformal_05_coverage)}</div>
      <div class="kpi-sub">avg |C₉₅| = ${hl.conformal_05_avg_size.toFixed(3)} · 90%: ${fmtPct(hl.conformal_10_coverage)}</div>
    </div>
    <div class="kpi-cell">
      <div class="kpi-label">${t(lang, 'kpi_stress')}</div>
      <div class="kpi-value coral tabular">${fmtPct(hl.fog_s4_accuracy, 1)} / ${fmtPct(hl.noise_s4_accuracy, 1)}</div>
      <div class="kpi-sub">clean ${fmtPct(hl.clean_accuracy, 1)} · dark ${fmtPct(hl.brightness_s4_accuracy, 1)}</div>
    </div>
  `;

  document.getElementById('bench-test-count').textContent = `n_test = ${ds.split_counts.test.toLocaleString()}`;
  const tbody = document.querySelector('#benchmark-table tbody');
  tbody.innerHTML = summary.models.map((m) => `
    <tr class="${m.key === 'resnet18_calibrated' ? 'is-highlight' : ''}">
      <td><strong>${m.label}</strong><span class="model-family">${m.family}</span></td>
      <td class="mono tabular">${fmtPct(m.val_macro_f1)}</td>
      <td class="mono tabular">${fmtPct(m.test_accuracy)}</td>
      <td class="mono tabular">${fmtPct(m.test_macro_f1)}</td>
      <td class="mono tabular">${m.test_log_loss.toFixed(4)}</td>
      <td class="mono tabular">${m.test_brier_score.toFixed(4)}</td>
      <td class="mono tabular">${fmtPct(m.test_ece)}</td>
    </tr>
  `).join('');

  const sel = document.getElementById('per-class-model');
  sel.innerHTML = summary.models.map((m) => `<option value="${m.key}">${m.label}</option>`).join('');
  sel.value = state.perClassModel;
  const active = summary.models.find((m) => m.key === state.perClassModel) || cnn;
  renderPerClassChart(document.getElementById('per-class-chart'), active.per_class, ds.class_labels, lang);
}

function renderCalibrationAndConformal() {
  const { cal, conf } = { cal: state.calConf.calibration, conf: state.calConf.conformal };
  const after = cal.test_after;
  const before = cal.test_before;
  document.getElementById('cal-stats-row').innerHTML = `
    <div><div class="stat-mini-label">T* (val)</div><div class="stat-mini-val tabular">${cal.temperature.toFixed(4)}</div></div>
    <div><div class="stat-mini-label">ECE</div><div class="stat-mini-val tabular">${fmtPct(before.ece)} → ${fmtPct(after.ece)}</div></div>
    <div><div class="stat-mini-label">Log-Loss</div><div class="stat-mini-val tabular">${before.log_loss.toFixed(3)} → ${after.log_loss.toFixed(3)}</div></div>
    <div><div class="stat-mini-label">Brier</div><div class="stat-mini-val tabular">${before.brier_score.toFixed(3)} → ${after.brier_score.toFixed(3)}</div></div>
  `;
  renderReliabilityChart(document.getElementById('reliability-chart'), cal, state.relMode);

  const aRep = conf.alphas[state.confAlpha];
  document.getElementById('conf-stats-row').innerHTML = `
    <div><div class="stat-mini-label">${t(lang, 'conf_target')}</div><div class="stat-mini-val tabular">${fmtPct(aRep.target_coverage, 0)}</div></div>
    <div><div class="stat-mini-label">${t(lang, 'conf_empirical')}</div><div class="stat-mini-val tabular" style="color:var(--accent);">${fmtPct(aRep.empirical_coverage)}</div></div>
    <div><div class="stat-mini-label">${t(lang, 'conf_avg_sz')}</div><div class="stat-mini-val tabular">${aRep.avg_set_size.toFixed(3)}</div></div>
    <div><div class="stat-mini-label">${t(lang, 'conf_qhat')}</div><div class="stat-mini-val tabular">${aRep.q_hat.toFixed(4)}</div></div>
  `;
  renderConformalCharts(
    document.getElementById('conformal-size-chart'),
    document.getElementById('conformal-class-chart'),
    aRep,
    state.summary.dataset.class_labels,
    lang,
    t(lang, 'conf_size_hist'),
    t(lang, 'conf_by_class'),
  );
  const lacNoteEl = document.getElementById('conformal-lac-note');
  if (lacNoteEl) {
    const cnnAcc = state.calConf.calibration.test_after.accuracy;
    lacNoteEl.textContent = t(lang, 'conf_lac_note', {
      acc: (cnnAcc * 100).toFixed(2),
      tgt: (aRep.target_coverage * 100).toFixed(0),
      qhat: aRep.q_hat.toFixed(4),
      empty: aRep.set_size_histogram['0'] ?? 0,
      multi: (aRep.set_size_histogram['2'] ?? 0) + (aRep.set_size_histogram['3+'] ?? 0),
    });
  }
}

function renderStress() {
  const { stress, summary } = state;
  renderStressChart(document.getElementById('stress-chart'), stress, state.stressMetric);

  const vs = stress.visual_strip;
  const clsLbl = classLabel(summary.dataset.class_labels, vs.class_name, lang);
  document.getElementById('stress-strip-title').textContent = t(lang, 'stress_strip_label', {
    cls: clsLbl,
    conf: `${(vs.clean_confidence * 100).toFixed(1)}%`,
  });

  const stripImgs = vs.images[state.stressCorr];
  const series = stress.corruptions[state.stressCorr];
  document.getElementById('stress-strip-grid').innerHTML = stripImgs.map((src, idx) => {
    const pt = series[idx];
    return `
      <div class="stress-frame">
        <img src="${src}" alt="${state.stressCorr} severity ${idx}" loading="lazy" />
        <div class="stress-frame-cap">
          <span>S${idx}</span>
          <span>${fmtPct(pt.accuracy, 1)}</span>
        </div>
      </div>`;
  }).join('');

  document.getElementById('stress-table-wrap').innerHTML = `
    <table class="audit-table">
      <thead>
        <tr>
          <th>${t(lang, 'severity')}</th>
          <th>Params</th>
          <th>${t(lang, 'sm_acc')}</th>
          <th>${t(lang, 'sm_f1')}</th>
          <th>${t(lang, 'sm_ece')}</th>
          <th>${t(lang, 'sm_cov')}</th>
          <th>${t(lang, 'sm_size')}</th>
        </tr>
      </thead>
      <tbody>
        ${series.map((pt) => `
          <tr>
            <td style="text-align:left;" class="mono">${pt.severity === 0 ? 'S0 (Clean)' : `S${pt.severity}`}</td>
            <td class="mono" style="color:var(--ink-faint);">${pt.param_label}</td>
            <td class="mono tabular">${fmtPct(pt.accuracy)}</td>
            <td class="mono tabular">${fmtPct(pt.macro_f1)}</td>
            <td class="mono tabular">${fmtPct(pt.ece)}</td>
            <td class="mono tabular">${fmtPct(pt.conformal_05_coverage)}</td>
            <td class="mono tabular">${pt.conformal_05_avg_size.toFixed(3)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderMethodology() {
  const { summary } = state;
  const ds = summary.dataset;
  const tr = summary.training;

  const protoEn = [
    `<strong>Dataset Validation:</strong> All ${ds.total_images.toLocaleString()} EuroSAT RGB files verified as 64×64×3 RGB; MD5 hashes computed per image (${ds.duplicate_md5_groups} duplicate hash group(s) kept strictly inside one split).`,
    `<strong>Stratified Split (seed=${ds.seed}):</strong> ${ds.split_counts.train.toLocaleString()} train / ${ds.split_counts.val.toLocaleString()} val / ${ds.split_counts.test.toLocaleString()} test (${ds.split_strategy}). Zero overlap in image_id, rel_path, or MD5.`,
    `<strong>Classical Baselines:</strong> ${summary.classical_features.feature_count} deterministic features (per-channel RGB statistics, ratios, 8-bin histograms, GLCM texture at d=1,2). Scaler fitted on train only; hyperparameters tuned strictly on val.`,
    `<strong>ResNet18 Fine-Tuning:</strong> Pretrained ImageNet1K_V1, resized to ${tr.img_size}×${tr.img_size}, trained ${tr.epochs_total} epochs on ${tr.device} (${tr.total_train_seconds.toFixed(1)}s). Checkpoint selected solely by lowest val loss (epoch ${tr.best_epoch}).`,
    `<strong>Post-Hoc Statistical Audit:</strong> Temperature T* and Split Conformal quantiles q̂ (α=0.05, 0.10) fitted exclusively on val and evaluated ONCE on the untouched test split.`,
  ];
  const protoId = [
    `<strong>Validasi Dataset:</strong> Seluruh ${ds.total_images.toLocaleString()} berkas EuroSAT RGB diverifikasi 64×64×3 RGB; hash MD5 dihitung per citra (${ds.duplicate_md5_groups} grup duplikat MD5 dikunci di satu split yang sama).`,
    `<strong>Split Terstratifikasi (seed=${ds.seed}):</strong> ${ds.split_counts.train.toLocaleString()} train / ${ds.split_counts.val.toLocaleString()} val / ${ds.split_counts.test.toLocaleString()} test (${ds.split_strategy}). Nol tumpang tindih image_id, rel_path, maupun MD5.`,
    `<strong>Baseline Klasik:</strong> ${summary.classical_features.feature_count} fitur deterministik (statistik RGB per kanal, rasio spektral RGB, histogram 8-bin, tekstur GLCM d=1,2). Scaler di-fit di train; hyperparameter dipilih di val.`,
    `<strong>Fine-Tuning ResNet18:</strong> ImageNet1K_V1, ukuran ${tr.img_size}×${tr.img_size}, dilatih ${tr.epochs_total} epoch di ${tr.device} (${tr.total_train_seconds.toFixed(1)} detik). Checkpoint terbaik dipilih dari val loss terendah (epoch ${tr.best_epoch}).`,
    `<strong>Audit Statistika Pasca-Latih:</strong> Suhu T* dan kuantil Split Conformal q̂ (α=0.05, 0.10) dihitung khusus di split val dan dievaluasi SEKALI di split test yang tidak tersentuh.`,
  ];

  const limEn = [
    `<strong>Geographic Domain Shift (Not Valid for Indonesia):</strong> EuroSAT originates exclusively from European Sentinel-2 scenes (Helber et al., 2019). It cannot be assumed valid for Indonesian or tropical ecosystems (rice paddies, oil palm, monsoon cloud cover, tropical urban density).`,
    `<strong>Not for Official Mapping:</strong> This is a reproducible research &amp; auditing portfolio project—never a substitute for official cadastral, forestry, agrarian, or environmental regulatory mapping.`,
    `<strong>RGB-Only Spectral Limitation:</strong> Only 3 visible bands (R, G, B) at 64×64 px (~10 m/pixel, 640×640 m patch) are used. Missing NIR/SWIR bands reduce discrimination among visually similar crop and vegetation types.`,
    `<strong>Synthetic Stress Tests:</strong> Fog/haze, brightness drop, and Gaussian noise approximate operational shifts mathematically; real atmospheric scattering, cloud shadows, and sensor artifacts are more complex.`,
    `<strong>Single-Seed Evaluation &amp; Exchangeability:</strong> Split conformal guarantees rely on i.i.d./exchangeable data; under strong domain shift (see Stress Test S3–S4), empirical coverage can degrade.`,
  ];
  const limId = [
    `<strong>Domain Geografis Eropa (Tidak Berlaku untuk Indonesia):</strong> EuroSAT berasal khusus dari lanskap Sentinel-2 Eropa (Helber dkk., 2019). Model tidak boleh dianggap valid untuk ekosistem Indonesia/tropis (sawah, sawit, tutupan awan monsun, kepadatan urban tropis).`,
    `<strong>Bukan untuk Pemetaan Resmi:</strong> Ini adalah proyek riset &amp; audit portofolio—bukan pengganti peta resmi kadastral, kehutanan, agraria, atau keputusan regulasi tata ruang.`,
    `<strong>Keterbatasan Kanal RGB:</strong> Hanya 3 kanal tampak (R, G, B) berukuran 64×64 px (~10 m/piksel) yang dipakai. Ketiadaan kanal NIR/SWIR membatasi pembedaan antara jenis tanaman dan vegetasi yang mirip secara visual.`,
    `<strong>Stress Test Sintetik:</strong> Kabut/haze, penurunan kecerahan, dan noise Gaussian memodelkan degradasi secara matematis; hamburan atmosfer nyata, bayangan awan, dan artefak sensor jauh lebih kompleks.`,
    `<strong>Evaluasi Satu Seed &amp; Asumsi Exchangeability:</strong> Jaminan Split Conformal mengasumsikan data dapat dipertukarkan; di bawah pergeseran distribusi berat (Stress Test S3–S4), coverage empiris dapat turun.`,
  ];

  document.getElementById('method-list').innerHTML = (lang === 'id' ? protoId : protoEn).map((s) => `<li>${s}</li>`).join('');
  document.getElementById('limitations-list').innerHTML = (lang === 'id' ? limId : limEn).map((s) => `<li>${s}</li>`).join('');
  document.getElementById('footer-meta').textContent = `generated ${summary.generated_at_utc} · assets ${summary.assets_budget.total_mb.toFixed(2)} MB`;
}

function renderAll() {
  applyStaticI18n();
  if (!state.summary) return;
  renderOverview();
  cmCtrl.render();
  galleryCtrl.render();
  renderCalibrationAndConformal();
  renderStress();
  renderMethodology();
}

function bindEvents() {
  document.getElementById('theme-toggle').addEventListener('click', () => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('lang-toggle').addEventListener('click', () => {
    lang = lang === 'en' ? 'id' : 'en';
    try {
      localStorage.setItem('eurosat-audit-lang', lang);
    } catch (_) {}
    renderAll();
  });

  document.getElementById('per-class-model').addEventListener('change', (ev) => {
    state.perClassModel = ev.target.value;
    renderOverview();
  });

  document.querySelectorAll('#rel-mode-switch [data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.relMode = btn.dataset.mode;
      document.querySelectorAll('#rel-mode-switch [data-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderCalibrationAndConformal();
    });
  });

  document.querySelectorAll('#conf-alpha-switch [data-alpha]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.confAlpha = btn.dataset.alpha;
      document.querySelectorAll('#conf-alpha-switch [data-alpha]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderCalibrationAndConformal();
    });
  });

  document.querySelectorAll('#stress-metric-switch [data-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stressMetric = btn.dataset.metric;
      document.querySelectorAll('#stress-metric-switch [data-metric]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderStress();
    });
  });

  document.querySelectorAll('#stress-corr-switch [data-corr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stressCorr = btn.dataset.corr;
      document.querySelectorAll('#stress-corr-switch [data-corr]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderStress();
    });
  });

  // Portfolio embed visibility protocol support
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.type !== 'portfolio-embed-visibility') return;
    document.documentElement.classList.toggle('is-embed-hidden', !d.visible);
  });

  // Active section highlight in nav
  const navLinks = Array.from(document.querySelectorAll('.nav-link'));
  const io = new IntersectionObserver((entries) => {
    const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
    if (vis.length > 0) {
      const id = `#${vis[0].target.id}`;
      navLinks.forEach((lnk) => lnk.classList.toggle('is-active', lnk.getAttribute('href') === id));
    }
  }, { rootMargin: '-20% 0px -65% 0px', threshold: [0.1, 0.35] });
  document.querySelectorAll('main > section[id]').forEach((sec) => io.observe(sec));
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function init() {
  applyTheme(theme);
  applyStaticI18n();
  bindEvents();
  try {
    const [summary, cm, calConf, stress, samples] = await Promise.all([
      fetchJson('data/summary.json'),
      fetchJson('data/confusion_matrix.json'),
      fetchJson('data/calibration_conformal.json'),
      fetchJson('data/stress_test.json'),
      fetchJson('data/samples.json'),
    ]);
    state.summary = summary;
    state.cm = cm;
    state.calConf = calConf;
    state.stress = stress;
    state.samples = samples;

    galleryCtrl = createGalleryController({ samplesData: samples, getLang: () => lang });
    cmCtrl = createConfusionMatrixController({
      cmData: cm,
      samplesData: samples,
      onSelectSample: (sid) => galleryCtrl.selectSampleById(sid),
      getLang: () => lang,
    });
    renderAll();
  } catch (err) {
    const errBox = document.getElementById('error-container');
    errBox.hidden = false;
    errBox.innerHTML = `<div class="error-banner"><strong>${t(lang, 'err_title')}</strong><p style="margin:6px 0 0;">${t(lang, 'err_body')} <span class="mono">(${String(err.message)})</span></p></div>`;
  }
}

init();
