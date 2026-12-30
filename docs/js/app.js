// Main application bootstrapper for EuroSAT Land-Cover Audit (single monochrome-gray Orbital Plate design)

import {
  renderConformalCharts,
  renderPerClassChart,
  renderReliabilityChart,
  renderStressChart,
} from './charts.js';
import { createGalleryController } from './gallery.js';
import { I18N, classLabel, t } from './i18n.js';
import { createConfusionMatrixController } from './matrix.js';

const HERO_PREFERRED_IDS = [
  'Forest_1612',
  'Residential_2541',
  'River_1941',
  'AnnualCrop_2853',
  'Industrial_1412',
  'SeaLake_1035',
];

function resolveInitialLang() {
  try {
    const urlLang = new URLSearchParams(window.location.search).get('lang');
    if (urlLang === 'en' || urlLang === 'id') return urlLang;
  } catch (_) {}
  try {
    const saved = localStorage.getItem('eurosat-audit-lang');
    if (saved === 'en' || saved === 'id') return saved;
  } catch (_) {}
  return document.documentElement.getAttribute('lang') === 'id' ? 'id' : 'en';
}

let lang = resolveInitialLang();
let showTechCols = false;

const state = {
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

function fmtInt(n) {
  return Number(n).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
}

function fmtPct(v, digits = 2) {
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtNum(v, digits = 4) {
  const s = Number(v).toFixed(digits);
  return lang === 'id' ? s.replace('.', ',') : s;
}

function syncBenchTechToggle() {
  const btn = document.getElementById('bench-tech-toggle');
  const table = document.getElementById('benchmark-table');
  if (table) table.classList.toggle('show-tech-cols', showTechCols);
  if (btn) {
    btn.setAttribute('aria-pressed', String(showTechCols));
    btn.textContent = t(lang, showTechCols ? 'bench_tech_hide' : 'bench_tech_toggle');
  }
}

function applyStaticI18n() {
  document.documentElement.setAttribute('lang', lang);
  document.title = t(lang, 'page_title');
  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta) descMeta.setAttribute('content', t(lang, 'meta_description'));

  const langBtn = document.getElementById('lang-toggle');
  if (langBtn) {
    langBtn.textContent = lang === 'en' ? 'ID' : 'EN';
    langBtn.setAttribute('aria-label', lang === 'en' ? 'Switch language to Indonesian' : 'Ganti bahasa ke Inggris');
  }

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    const val = I18N[lang][key];
    if (val !== undefined && !val.includes('{')) el.textContent = val;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (I18N[lang][key] !== undefined) el.setAttribute('placeholder', I18N[lang][key]);
  });

  syncBenchTechToggle();
}

function pickHeroSamples(samplesList) {
  const byId = new Map(samplesList.map((s) => [s.image_id, s]));
  const picked = [];
  const usedIds = new Set();
  const usedClasses = new Set();

  for (const id of HERO_PREFERRED_IDS) {
    const s = byId.get(id);
    if (s) {
      picked.push(s);
      usedIds.add(s.image_id);
      usedClasses.add(s.true_class);
    }
  }

  if (picked.length < 6) {
    for (const s of samplesList) {
      if (picked.length >= 6) break;
      if (s.is_correct && !usedIds.has(s.image_id) && !usedClasses.has(s.true_class)) {
        picked.push(s);
        usedIds.add(s.image_id);
        usedClasses.add(s.true_class);
      }
    }
  }
  return picked.slice(0, 6);
}

function renderHeroSatGrid() {
  const grid = document.getElementById('hero-sat-grid');
  if (!grid || !state.samples) return;

  const tiles = pickHeroSamples(state.samples.samples);
  grid.innerHTML = tiles.map((s) => {
    const clsLbl = classLabel(state.samples.class_labels, s.true_class, lang);
    const confPct = Math.round(s.confidence * 100);
    return `
      <button type="button" class="hero-sat-tile" data-hero-sample="${s.image_id}" aria-label="${t(lang, 'hero_tile_aria', { cls: clsLbl, conf: confPct })}">
        <img src="${s.orig_url}" alt="${clsLbl}" loading="eager" />
        <span class="hero-sat-cap">
          <span class="status-dot ok" aria-hidden="true"></span>
          <span class="hero-sat-name">${clsLbl}</span>
          <span class="hero-sat-conf mono tabular">${confPct}%</span>
        </span>
      </button>`;
  }).join('');

  grid.querySelectorAll('[data-hero-sample]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (galleryCtrl) galleryCtrl.selectSampleById(btn.dataset.heroSample);
      const gal = document.getElementById('gallery');
      if (gal) gal.scrollIntoView({ behavior: 'smooth' });
    });
  });
}

function renderOverview() {
  const { summary, calConf, samples } = state;
  const ds = summary.dataset;
  const hl = summary.highlights;
  const cnn = summary.models.find((m) => m.key === 'resnet18_calibrated');
  const bestBase = summary.models.find((m) => m.key === hl.best_baseline_key);
  const testN = ds.split_counts.test;
  const mistakes = samples ? samples.total_test_misclassified : Math.round((1 - cnn.test_accuracy) * testN);
  const unsureCount = calConf.conformal.alphas['0.05'].set_size_histogram['0'] ?? 0;

  const heroMetaEl = document.getElementById('hero-meta-strip');
  if (heroMetaEl) {
    heroMetaEl.textContent = t(lang, 'hero_meta', {
      total: fmtInt(ds.total_images),
      classes: ds.num_classes,
      test: fmtInt(testN),
    });
  }

  renderHeroSatGrid();

  const gainPp = (cnn.test_accuracy - bestBase.test_accuracy) * 100;
  const kpiStrip = document.getElementById('kpi-strip');
  if (kpiStrip) {
    kpiStrip.innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">${t(lang, 'kpi_cnn_acc')}</div>
        <div class="kpi-value accent tabular" style="color:var(--verify);">${fmtPct(cnn.test_accuracy)}</div>
        <div class="kpi-sub">${t(lang, 'kpi_cnn_sub', {
          err: fmtInt(mistakes),
          n: fmtInt(testN),
          gain: fmtNum(gainPp, 1),
          base: bestBase.label.split(' ')[0],
        })}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">${t(lang, 'kpi_ece')}</div>
        <div class="kpi-value tabular">${fmtPct(hl.ece_after)}</div>
        <div class="kpi-sub">${t(lang, 'kpi_ece_sub', { raw: fmtPct(hl.ece_before) })}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">${t(lang, 'kpi_conf')}</div>
        <div class="kpi-value tabular">${fmtPct(hl.conformal_05_coverage)}</div>
        <div class="kpi-sub">${t(lang, 'kpi_conf_sub', {
          unsure: fmtInt(unsureCount),
          c90: fmtPct(hl.conformal_10_coverage, 1),
        })}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">${t(lang, 'kpi_stress')}</div>
        <div class="kpi-value coral tabular" style="color:var(--signal);">${fmtPct(hl.fog_s4_accuracy, 1)} / ${fmtPct(hl.noise_s4_accuracy, 1)}</div>
        <div class="kpi-sub">${t(lang, 'kpi_stress_sub', {
          clean: fmtPct(hl.clean_accuracy, 1),
          dark: fmtPct(hl.brightness_s4_accuracy, 1),
        })}</div>
      </div>
    `;
  }

  const benchSub = document.getElementById('bench-test-count');
  if (benchSub) benchSub.textContent = t(lang, 'bench_sub', { n: fmtInt(testN) });

  const tbody = document.querySelector('#benchmark-table tbody');
  if (tbody) {
    tbody.innerHTML = summary.models.map((m) => `
      <tr class="${m.key === 'resnet18_calibrated' ? 'is-highlight' : ''}">
        <td><strong>${m.label}</strong><span class="model-family">${m.family}</span></td>
        <td class="col-tech mono tabular">${fmtPct(m.val_macro_f1)}</td>
        <td class="mono tabular">${fmtPct(m.test_accuracy)}</td>
        <td class="mono tabular">${fmtPct(m.test_macro_f1)}</td>
        <td class="col-tech mono tabular">${m.test_log_loss.toFixed(4)}</td>
        <td class="col-tech mono tabular">${m.test_brier_score.toFixed(4)}</td>
        <td class="col-tech mono tabular">${fmtPct(m.test_ece)}</td>
      </tr>
    `).join('');
  }
  syncBenchTechToggle();

  const sel = document.getElementById('per-class-model');
  if (sel) {
    sel.innerHTML = summary.models.map((m) => `<option value="${m.key}">${m.label}</option>`).join('');
    sel.value = state.perClassModel;
  }
  const active = summary.models.find((m) => m.key === state.perClassModel) || cnn;
  renderPerClassChart(document.getElementById('per-class-chart'), active.per_class, ds.class_labels, lang);
}

function renderCalibrationAndConformal() {
  const { calibration: cal, conformal: conf } = state.calConf;
  const after = cal.test_after;
  const before = cal.test_before;

  const calStats = document.getElementById('cal-stats-row');
  if (calStats) {
    calStats.innerHTML = `
      <div><div class="stat-mini-label">${t(lang, 'cal_stat_temp')}</div><div class="stat-mini-val tabular">${cal.temperature.toFixed(4)}</div></div>
      <div><div class="stat-mini-label">${t(lang, 'cal_stat_ece')}</div><div class="stat-mini-val tabular">${fmtPct(before.ece)} → ${fmtPct(after.ece)}</div></div>
      <div><div class="stat-mini-label">${t(lang, 'cal_stat_ll')}</div><div class="stat-mini-val tabular">${before.log_loss.toFixed(3)} → ${after.log_loss.toFixed(3)}</div></div>
      <div><div class="stat-mini-label">${t(lang, 'cal_stat_brier')}</div><div class="stat-mini-val tabular">${before.brier_score.toFixed(3)} → ${after.brier_score.toFixed(3)}</div></div>
    `;
  }
  renderReliabilityChart(document.getElementById('reliability-chart'), cal, state.relMode, lang);

  const aRep = conf.alphas[state.confAlpha];
  const confStats = document.getElementById('conf-stats-row');
  if (confStats) {
    confStats.innerHTML = `
      <div><div class="stat-mini-label">${t(lang, 'conf_target')}</div><div class="stat-mini-val tabular">${fmtPct(aRep.target_coverage, 0)}</div></div>
      <div><div class="stat-mini-label">${t(lang, 'conf_empirical')}</div><div class="stat-mini-val tabular" style="color:var(--verify);">${fmtPct(aRep.empirical_coverage)}</div></div>
      <div><div class="stat-mini-label">${t(lang, 'conf_avg_sz')}</div><div class="stat-mini-val tabular">${aRep.avg_set_size.toFixed(3)}</div></div>
      <div><div class="stat-mini-label">${t(lang, 'conf_qhat')}</div><div class="stat-mini-val tabular">${aRep.q_hat.toFixed(4)}</div></div>
    `;
  }
  renderConformalCharts(
    document.getElementById('conformal-size-chart'),
    document.getElementById('conformal-class-chart'),
    aRep,
    state.summary.dataset.class_labels,
    lang,
    t(lang, 'conf_size_hist'),
    t(lang, 'conf_by_class'),
  );

  const techBodyEl = document.getElementById('cal-tech-body');
  if (techBodyEl) {
    techBodyEl.textContent = t(lang, 'cal_tech_body', {
      temp: fmtNum(cal.temperature, 4),
      nval: fmtInt(conf.n_calibration),
      ll0: fmtNum(before.log_loss, 4),
      ll1: fmtNum(after.log_loss, 4),
      br0: fmtNum(before.brier_score, 4),
      br1: fmtNum(after.brier_score, 4),
      e0: fmtPct(before.ece),
      e1: fmtPct(after.ece),
      qhat: fmtNum(aRep.q_hat, 4),
      prob: fmtNum(aRep.prob_threshold * 100, 1),
    });
  }

  const lacNoteEl = document.getElementById('conformal-lac-note');
  if (lacNoteEl) {
    const cnnAcc = after.accuracy;
    lacNoteEl.textContent = t(lang, 'conf_lac_note', {
      acc: fmtNum(cnnAcc * 100, 1),
      tgt: (aRep.target_coverage * 100).toFixed(0),
      qhat: fmtNum(aRep.q_hat, 4),
      empty: fmtInt(aRep.set_size_histogram['0'] ?? 0),
      multi: fmtInt((aRep.set_size_histogram['2'] ?? 0) + (aRep.set_size_histogram['3+'] ?? 0)),
    });
  }
}

function renderStress() {
  const { stress, summary } = state;
  const noteEl = document.querySelector('#stress [data-i18n="stress_note"]');
  if (noteEl) {
    noteEl.textContent = t(lang, 'stress_note', { n: fmtInt(stress.n_test) });
  }

  const vs = stress.visual_strip;
  const clsLbl = classLabel(summary.dataset.class_labels, vs.class_name, lang);
  const stripTitleEl = document.getElementById('stress-strip-title');
  if (stripTitleEl) {
    stripTitleEl.textContent = t(lang, 'stress_strip_label', {
      cls: clsLbl,
      conf: `${(vs.clean_confidence * 100).toFixed(1)}%`,
    });
  }

  const corrLabel = state.stressCorr === 'fog_haze'
    ? t(lang, 'corr_fog')
    : state.stressCorr === 'brightness_drop'
      ? t(lang, 'corr_bright')
      : t(lang, 'corr_noise');

  const stripImgs = vs.images[state.stressCorr];
  const series = stress.corruptions[state.stressCorr];
  const stripGridEl = document.getElementById('stress-strip-grid');
  if (stripGridEl) {
    stripGridEl.innerHTML = stripImgs.map((src, idx) => {
      const pt = series[idx];
      const sevLbl = pt.severity === 0 ? t(lang, 'sev_clean') : `S${pt.severity}`;
      const isDrop = pt.accuracy < 0.80;
      return `
        <div class="stress-frame ${isDrop ? 'is-drop' : ''}" aria-label="${t(lang, 'stress_tile_aria', { corr: corrLabel, sev: sevLbl, acc: fmtPct(pt.accuracy, 1) })}">
          <img src="${src}" alt="${corrLabel} ${sevLbl}" loading="lazy" />
          <div class="stress-frame-cap">
            <span>${sevLbl}</span>
            <span class="tabular" style="${isDrop ? 'color:var(--signal);font-weight:600;' : ''}">${fmtPct(pt.accuracy, 1)}</span>
          </div>
        </div>`;
    }).join('');
  }

  renderStressChart(document.getElementById('stress-chart'), stress, state.stressMetric, lang);

  const tableWrapEl = document.getElementById('stress-table-wrap');
  if (tableWrapEl) {
    tableWrapEl.innerHTML = `
      <table class="audit-table">
        <thead>
          <tr>
            <th>${t(lang, 'severity')}</th>
            <th>${t(lang, 'th_params')}</th>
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
              <td style="text-align:left;" class="mono">${pt.severity === 0 ? t(lang, 'sev_clean') : `S${pt.severity}`}</td>
              <td class="mono" style="color:var(--ink-faint);">${pt.severity === 0 ? t(lang, 'stress_clean_param') : pt.param_label}</td>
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
}

function renderMethodology() {
  const { summary, calConf } = state;
  const ds = summary.dataset;
  const tr = summary.training;
  const conf = calConf.conformal;

  const limListEl = document.getElementById('limitations-list');
  if (limListEl) {
    limListEl.innerHTML = [1, 2, 3].map((idx) => (
      `<li><strong>${t(lang, `lim_${idx}_title`)}</strong> ${t(lang, `lim_${idx}_body`)}</li>`
    )).join('');
  }

  const methListEl = document.getElementById('method-list');
  if (methListEl) {
    const items = [
      t(lang, 'meth_1', {
        total: fmtInt(ds.total_images),
        w: ds.image_size[0],
        h: ds.image_size[1],
        train: fmtInt(ds.split_counts.train),
        val: fmtInt(ds.split_counts.val),
        test: fmtInt(ds.split_counts.test),
        seed: ds.seed,
        dup: ds.duplicate_md5_groups,
      }),
      t(lang, 'meth_2', { feats: summary.classical_features.feature_count }),
      t(lang, 'meth_3', {
        size: tr.img_size,
        epochs: tr.epochs_total,
        device: tr.device,
        secs: fmtNum(tr.total_train_seconds, 1),
        best: tr.best_epoch,
      }),
      t(lang, 'meth_4', {
        temp: fmtNum(calConf.calibration.temperature, 4),
        q05: fmtNum(conf.alphas['0.05'].q_hat, 4),
        q10: fmtNum(conf.alphas['0.10'].q_hat, 4),
      }),
      t(lang, 'meth_5', {
        ts: summary.generated_at_utc,
        mb: fmtNum(summary.assets_budget.total_mb, 2),
        maxMb: summary.assets_budget.max_mb.toFixed(0),
      }),
    ];
    methListEl.innerHTML = items.map((s) => `<li>${s}</li>`).join('');
  }

  const footerMeta = document.getElementById('footer-meta');
  if (footerMeta) {
    footerMeta.textContent = t(lang, 'footer_meta_fmt', {
      date: String(summary.generated_at_utc).slice(0, 10),
    });
  }
}

function renderAll() {
  applyStaticI18n();
  if (!state.summary) return;
  renderOverview();
  if (cmCtrl) cmCtrl.render();
  if (galleryCtrl) galleryCtrl.render();
  renderCalibrationAndConformal();
  renderStress();
  renderMethodology();
}

function bindEvents() {
  const langToggle = document.getElementById('lang-toggle');
  if (langToggle) {
    langToggle.addEventListener('click', () => {
      lang = lang === 'en' ? 'id' : 'en';
      try {
        localStorage.setItem('eurosat-audit-lang', lang);
      } catch (_) {}
      renderAll();
    });
  }

  const benchToggle = document.getElementById('bench-tech-toggle');
  if (benchToggle) {
    benchToggle.addEventListener('click', () => {
      showTechCols = !showTechCols;
      syncBenchTechToggle();
    });
  }

  const perClassSel = document.getElementById('per-class-model');
  if (perClassSel) {
    perClassSel.addEventListener('change', (ev) => {
      state.perClassModel = ev.target.value;
      renderOverview();
    });
  }

  document.querySelectorAll('#rel-mode-switch [data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.relMode = btn.dataset.mode;
      document.querySelectorAll('#rel-mode-switch [data-mode]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderCalibrationAndConformal();
    });
  });

  document.querySelectorAll('#conf-alpha-switch [data-alpha]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.confAlpha = btn.dataset.alpha;
      document.querySelectorAll('#conf-alpha-switch [data-alpha]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderCalibrationAndConformal();
    });
  });

  document.querySelectorAll('#stress-metric-switch [data-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stressMetric = btn.dataset.metric;
      document.querySelectorAll('#stress-metric-switch [data-metric]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderStress();
    });
  });

  document.querySelectorAll('#stress-corr-switch [data-corr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stressCorr = btn.dataset.corr;
      document.querySelectorAll('#stress-corr-switch [data-corr]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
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
  if (navLinks.length > 0 && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (vis.length > 0) {
        const id = `#${vis[0].target.id}`;
        navLinks.forEach((lnk) => lnk.classList.toggle('is-active', lnk.getAttribute('href') === id));
      }
    }, { rootMargin: '-20% 0px -65% 0px', threshold: [0.1, 0.35] });
    document.querySelectorAll('main > section[id]').forEach((sec) => io.observe(sec));
  }
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function init() {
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
    if (errBox) {
      errBox.hidden = false;
      errBox.innerHTML = `<div class="error-banner"><strong>${t(lang, 'err_title')}</strong><p style="margin:6px 0 0;">${t(lang, 'err_body')} <span class="mono">(${String(err.message)})</span></p></div>`;
    }
  }
}

init();
