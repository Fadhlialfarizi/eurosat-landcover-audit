// Main application bootstrapper for EuroSAT Land-Cover Audit ("The Survey Plate", Phase B)

import {
  renderConformalCharts,
  renderPerClassChart,
  renderReliabilityChart,
  renderStressChart,
} from './charts.js';
import { createGalleryController } from './gallery.js';
import { initGlossaryPopover, termHelpBtn } from './glossary.js';
import { createGuessGameController } from './guess.js';
import { I18N, classLabel, t } from './i18n.js';
import { createConfusionMatrixController } from './matrix.js';

const REPO_URL = 'https://github.com/Fadhlialfarizi/eurosat-landcover-audit';
const NOTEBOOK_URL = 'https://github.com/Fadhlialfarizi/eurosat-landcover-audit/blob/main/notebooks/eurosat_landcover_audit_colab.ipynb';
const THEME_STORAGE_KEY = 'eurosat-survey-theme';

function resolveInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch (_) {}
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch (_) {}
  return 'light';
}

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
let theme = resolveInitialTheme();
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
  stressSeverity: 0,
};

let cmCtrl = null;
let galleryCtrl = null;
let guessCtrl = null;

function escHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtInt(n) {
  return Number(n).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
}

function fmtPct(v, digits = 2) {
  const s = (v * 100).toFixed(digits);
  return `${lang === 'id' ? s.replace('.', ',') : s}%`;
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

function populateGlossarySlots() {
  document.querySelectorAll('[data-term-slot]').forEach((slot) => {
    const key = slot.dataset.termSlot;
    slot.innerHTML = termHelpBtn(key, lang);
  });
}

function applyTheme(nextTheme) {
  theme = nextTheme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'dark' ? '#101915' : '#F4F0E6');
  }
  // Standard mental model: in Light mode show Moon (switch to dark); in Dark mode show Sun (switch to light)
  const sunIcon = document.getElementById('theme-icon-sun');
  const moonIcon = document.getElementById('theme-icon-moon');
  if (sunIcon) sunIcon.toggleAttribute('hidden', theme !== 'dark');
  if (moonIcon) moonIcon.toggleAttribute('hidden', theme === 'dark');

  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(theme === 'dark'));
    btn.setAttribute('aria-label', t(lang, theme === 'dark' ? 'theme_to_light' : 'theme_to_dark'));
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

  populateGlossarySlots();
  syncBenchTechToggle();
  applyTheme(theme);
}

function pickHeroMosaicSamples(samplesList) {
  // Deterministic 40-tile selection: 4 tiles per class across all 10 classes.
  // Classes with mistakes get 3 correct + 1 real mistake; Forest (0 mistakes) gets 4 correct.
  const byClass = Array.from({ length: 10 }, () => ({ correct: [], wrong: [] }));
  for (const s of samplesList) {
    if (s.true_idx >= 0 && s.true_idx < 10) {
      if (s.is_correct) byClass[s.true_idx].correct.push(s);
      else byClass[s.true_idx].wrong.push(s);
    }
  }

  const slotsByClass = byClass.map((bucket, clsIdx) => {
    const correctSorted = bucket.correct.slice().sort((a, b) => a.image_id.localeCompare(b.image_id));
    const wrongSorted = bucket.wrong.slice().sort((a, b) => b.confidence - a.confidence || a.image_id.localeCompare(b.image_id));
    const chosen = wrongSorted.length > 0
      ? [...correctSorted.slice(0, 3), wrongSorted[0]]
      : correctSorted.slice(0, 4);

    // Rotate mistake slot deterministically across rows so errors sit naturally throughout the 8x5 plate
    if (wrongSorted.length > 0 && chosen.length === 4) {
      const mistake = chosen.pop();
      const insertAt = clsIdx % 4;
      chosen.splice(insertAt, 0, mistake);
    }
    return chosen;
  });

  const interleaved = [];
  for (let pass = 0; pass < 4; pass++) {
    for (let c = 0; c < 10; c++) {
      if (slotsByClass[c][pass]) interleaved.push(slotsByClass[c][pass]);
    }
  }
  return interleaved.slice(0, 40);
}

function renderHeroSatGrid() {
  const grid = document.getElementById('hero-sat-grid');
  if (!grid || !state.samples) return;
  const captionEl = document.getElementById('hero-mosaic-caption');

  const setDefaultCaption = () => {
    if (!captionEl) return;
    captionEl.classList.remove('is-error', 'is-ok');
    captionEl.textContent = t(lang, 'mosaic_caption_default');
  };

  setDefaultCaption();
  const tiles = pickHeroMosaicSamples(state.samples.samples);
  const byId = new Map(tiles.map((s) => [s.image_id, s]));

  grid.innerHTML = tiles.map((s) => {
    const clsLbl = classLabel(state.samples.class_labels, s.true_class, lang);
    const predLbl = classLabel(state.samples.class_labels, s.pred_class, lang);
    const confStr = fmtNum(s.confidence * 100, 1);
    const confInt = Math.round(s.confidence * 100);
    const alt = t(lang, 'tile_alt', { true: clsLbl, pred: predLbl, conf: confStr });
    return `
      <button type="button" class="hero-sat-tile${s.is_correct ? '' : ' is-wrong'}" style="--tile-cls:var(--cls-${s.true_idx});" data-hero-sample="${escHtml(s.image_id)}" aria-label="${escHtml(t(lang, 'hero_tile_aria', { cls: clsLbl, conf: confInt }))}">
        <img src="${escHtml(s.orig_url)}" alt="${escHtml(alt)}" width="64" height="64" loading="eager" />
      </button>`;
  }).join('');

  const showTileCaption = (s) => {
    if (!captionEl || !s) return;
    const clsLbl = classLabel(state.samples.class_labels, s.true_class, lang);
    const predLbl = classLabel(state.samples.class_labels, s.pred_class, lang);
    const confStr = fmtNum(s.confidence * 100, 1);
    captionEl.classList.toggle('is-error', !s.is_correct);
    captionEl.classList.toggle('is-ok', Boolean(s.is_correct));
    captionEl.innerHTML = `<span class="cls-dot" style="background:var(--cls-${s.true_idx});" aria-hidden="true"></span><span>${escHtml(t(lang, 'mosaic_caption_tile', {
      id: s.image_id,
      true: clsLbl,
      pred: predLbl,
      conf: confStr,
    }))}</span>`;
  };

  grid.querySelectorAll('[data-hero-sample]').forEach((btn) => {
    const sample = byId.get(btn.dataset.heroSample);
    btn.addEventListener('mouseenter', () => showTileCaption(sample));
    btn.addEventListener('focus', () => showTileCaption(sample));
    btn.addEventListener('click', () => {
      const sid = btn.dataset.heroSample;
      setActiveTab('samples', { subView: 'gallery', updateHash: false });
      if (galleryCtrl) galleryCtrl.selectSampleById(sid);
      replaceHashQuietly(`#gallery?tile=${encodeURIComponent(sid)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  grid.onmouseleave = () => setDefaultCaption();
  grid.onfocusout = (ev) => {
    if (!grid.contains(ev.relatedTarget)) setDefaultCaption();
  };
}

function renderVerdictBlock() {
  const verdictGrid = document.getElementById('verdict-grid');
  if (!verdictGrid || !state.summary || !state.calConf || !state.stress) return;

  const { summary, calConf, samples, stress } = state;
  const ds = summary.dataset;
  const hl = summary.highlights;
  const cnn = summary.models.find((m) => m.key === 'resnet18_calibrated');
  const bestBase = summary.models.find((m) => m.key === hl.best_baseline_key);
  const testN = ds.split_counts.test;
  const mistakes = samples ? samples.total_test_misclassified : Math.round((1 - cnn.test_accuracy) * testN);
  const gainPp = (cnn.test_accuracy - bestBase.test_accuracy) * 100;
  const unsureCount = calConf.conformal.alphas['0.05'].set_size_histogram['0'] ?? 0;

  const cleanAcc = stress.corruptions.fog_haze[0].accuracy;
  const fogS4 = stress.corruptions.fog_haze[4].accuracy;
  const darkS4 = stress.corruptions.brightness_drop[4].accuracy;
  const noiseS4 = stress.corruptions.gaussian_noise[4].accuracy;
  const worstS4 = Math.min(fogS4, darkS4, noiseS4);

  const verdictNumEls = verdictGrid.innerHTML = `
    <article class="verdict-card is-verify">
      <div class="verdict-tag">${escHtml(t(lang, 'verdict_clean_tag'))}</div>
      <div class="verdict-num tabular">${escHtml(fmtPct(cnn.test_accuracy, 2))}</div>
      <h3>${escHtml(t(lang, 'verdict_1_title'))}</h3>
      <p>${escHtml(t(lang, 'verdict_1_body', {
        acc: fmtPct(cnn.test_accuracy),
        err: fmtInt(mistakes),
        n: fmtInt(testN),
        gain: fmtNum(gainPp, 1),
        base: bestBase.label.split(' ')[0],
      }))}</p>
    </article>
    <article class="verdict-card is-verify">
      <div class="verdict-tag">${escHtml(t(lang, 'kpi_ece'))} ${termHelpBtn('ece', lang)}</div>
      <div class="verdict-num tabular">${escHtml(fmtPct(hl.ece_after, 2))}</div>
      <h3>${escHtml(t(lang, 'verdict_2_title'))}</h3>
      <p>${escHtml(t(lang, 'verdict_2_body', {
        ece: fmtPct(hl.ece_after),
        raw: fmtPct(hl.ece_before),
        cov: fmtPct(hl.conformal_05_coverage),
        unsure: fmtInt(unsureCount),
      }))}</p>
      <div class="verdict-sub">${escHtml(t(lang, 'kpi_conf'))}: ${fmtPct(hl.conformal_05_coverage)} · ${termHelpBtn('safety_net', lang)} ${termHelpBtn('unsure', lang)} · 90%: ${fmtPct(hl.conformal_10_coverage, 1)}</div>
    </article>
    <article class="verdict-card is-signal">
      <div class="verdict-tag">${escHtml(t(lang, 'verdict_fog_tag'))}</div>
      <div class="verdict-num tabular">${escHtml(fmtPct(worstS4, 1))}</div>
      <h3>${escHtml(t(lang, 'verdict_3_title'))}</h3>
      <p>${escHtml(t(lang, 'verdict_3_body', {
        clean: fmtPct(cleanAcc, 1),
        fog: fmtPct(fogS4, 1),
        fogDrop: fmtNum((cleanAcc - fogS4) * 100, 1),
        dark: fmtPct(darkS4, 1),
        darkDrop: fmtNum((cleanAcc - darkS4) * 100, 1),
        noise: fmtPct(noiseS4, 1),
        noiseDrop: fmtNum((cleanAcc - noiseS4) * 100, 1),
      }))}</p>
    </article>
  `;
  const ctaErrorsBtn = document.getElementById('cta-errors');
  if (ctaErrorsBtn) {
    ctaErrorsBtn.textContent = t(lang, 'cta_errors', { err: fmtInt(mistakes) });
  }
  void verdictNumEls;
}

function renderSectionIntros() {
  const testN = state.summary.dataset.split_counts.test;
  const benchWhat = document.querySelector('[data-i18n="bench_what"]');
  if (benchWhat) benchWhat.textContent = t(lang, 'bench_what', { n: fmtInt(testN) });
  const cmWhat = document.querySelector('[data-i18n="cm_what"]');
  if (cmWhat) cmWhat.textContent = t(lang, 'cm_what', { n: fmtInt(testN) });
}

function renderAtlasClassStrip() {
  const listEl = document.getElementById('atlas-chip-list');
  if (!listEl || !state.summary) return;
  const cnn = state.summary.models.find((m) => m.key === 'resnet18_calibrated') || state.summary.models[0];
  const labels = state.summary.dataset.class_labels;
  listEl.innerHTML = cnn.per_class.map((d, idx) => {
    const cIdx = d.class_idx !== undefined ? d.class_idx : idx;
    const lbl = classLabel(labels, d.class_name, lang);
    return `
      <button type="button" class="atlas-chip" style="--cls-color:var(--cls-${cIdx});--cls-bg:var(--cls-${cIdx}-soft);" data-atlas-cls="${escHtml(d.class_name)}">
        <span class="cls-dot" style="background:var(--cls-${cIdx});" aria-hidden="true"></span>
        <span class="atlas-chip-label">${escHtml(lbl)}</span>
        <span class="atlas-chip-count">n=${fmtInt(d.support)}</span>
      </button>`;
  }).join('');

  listEl.querySelectorAll('[data-atlas-cls]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const clsName = btn.dataset.atlasCls;
      setActiveTab('samples', { subView: 'gallery', updateHash: false });
      if (galleryCtrl && typeof galleryCtrl.filterByClass === 'function') {
        galleryCtrl.filterByClass(clsName);
      }
      replaceHashQuietly('#gallery');
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
  renderAtlasClassStrip();
  renderVerdictBlock();
  renderSectionIntros();

  const gainPp = (cnn.test_accuracy - bestBase.test_accuracy) * 100;
  const kpiStrip = document.getElementById('kpi-strip');
  if (kpiStrip) {
    kpiStrip.innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">${escHtml(t(lang, 'kpi_cnn_acc'))}</div>
        <div class="kpi-value accent tabular" style="color:var(--verify);">${fmtPct(cnn.test_accuracy)}</div>
        <div class="kpi-sub">${escHtml(t(lang, 'kpi_cnn_sub', {
          err: fmtInt(mistakes),
          n: fmtInt(testN),
          gain: fmtNum(gainPp, 1),
          base: bestBase.label.split(' ')[0],
        }))}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">${escHtml(t(lang, 'kpi_ece'))} ${termHelpBtn('ece', lang)}</div>
        <div class="kpi-value tabular">${fmtPct(hl.ece_after)}</div>
        <div class="kpi-sub">${escHtml(t(lang, 'kpi_ece_sub', { raw: fmtPct(hl.ece_before) }))}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">${escHtml(t(lang, 'kpi_conf'))} ${termHelpBtn('safety_net', lang)}</div>
        <div class="kpi-value tabular">${fmtPct(hl.conformal_05_coverage)}</div>
        <div class="kpi-sub">${escHtml(t(lang, 'kpi_conf_sub', {
          unsure: fmtInt(unsureCount),
          c90: fmtPct(hl.conformal_10_coverage, 1),
        }))}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">${escHtml(t(lang, 'kpi_stress'))}</div>
        <div class="kpi-value coral tabular" style="color:var(--signal);">${fmtPct(hl.fog_s4_accuracy, 1)} / ${fmtPct(hl.noise_s4_accuracy, 1)}</div>
        <div class="kpi-sub">${escHtml(t(lang, 'kpi_stress_sub', {
          clean: fmtPct(hl.clean_accuracy, 1),
          dark: fmtPct(hl.brightness_s4_accuracy, 1),
        }))}</div>
      </div>
    `;
  }

  const benchSub = document.getElementById('bench-test-count');
  if (benchSub) benchSub.textContent = t(lang, 'bench_sub', { n: fmtInt(testN) });

  const tbody = document.querySelector('#benchmark-table tbody');
  if (tbody) {
    tbody.innerHTML = summary.models.map((m) => `
      <tr class="${m.key === 'resnet18_calibrated' ? 'is-highlight' : ''}">
        <td><strong>${escHtml(m.label)}</strong><span class="model-family">${escHtml(m.family)}</span></td>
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
    sel.innerHTML = summary.models.map((m) => `<option value="${escHtml(m.key)}">${escHtml(m.label)}</option>`).join('');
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
      <div><div class="stat-mini-label">${escHtml(t(lang, 'cal_stat_temp'))}</div><div class="stat-mini-val tabular">${cal.temperature.toFixed(4)}</div></div>
      <div><div class="stat-mini-label">${escHtml(t(lang, 'cal_stat_ece'))}</div><div class="stat-mini-val tabular">${fmtPct(before.ece)} → ${fmtPct(after.ece)}</div></div>
      <div><div class="stat-mini-label">${escHtml(t(lang, 'cal_stat_ll'))}</div><div class="stat-mini-val tabular">${before.log_loss.toFixed(3)} → ${after.log_loss.toFixed(3)}</div></div>
      <div><div class="stat-mini-label">${escHtml(t(lang, 'cal_stat_brier'))}</div><div class="stat-mini-val tabular">${before.brier_score.toFixed(3)} → ${after.brier_score.toFixed(3)}</div></div>
    `;
  }

  // A2 Trust Plain Sentence dynamically built from real JSON bins
  const plainEl = document.getElementById('cal-plain-sentence');
  if (plainEl) {
    const useRaw = state.relMode === 'before';
    const bins = useRaw ? before.reliability_bins : after.reliability_bins;
    const bin90 = bins.find((b) => b.bin_lower <= 0.90 && b.bin_upper >= 0.90);
    const topBin = bins.find((b) => b.bin_upper === 1.0) || bins[bins.length - 1];
    if (bin90 && topBin) {
      plainEl.textContent = t(lang, useRaw ? 'trust_plain_raw' : 'trust_plain_cal', {
        lo: fmtNum(bin90.bin_lower * 100, 1),
        hi: fmtNum(bin90.bin_upper * 100, 1),
        n: fmtInt(bin90.count),
        acc: fmtNum((bin90.avg_accuracy ?? 0) * 100, 1),
        topConf: fmtNum((topBin.avg_confidence ?? 0) * 100, 1),
        topN: fmtInt(topBin.count),
        topAcc: fmtNum((topBin.avg_accuracy ?? 0) * 100, 1),
      });
    } else {
      plainEl.textContent = '';
    }
  }

  renderReliabilityChart(document.getElementById('reliability-chart'), cal, state.relMode, lang);

  const aRep = conf.alphas[state.confAlpha];
  const confStats = document.getElementById('conf-stats-row');
  if (confStats) {
    confStats.innerHTML = `
      <div><div class="stat-mini-label">${escHtml(t(lang, 'conf_target'))}</div><div class="stat-mini-val tabular">${fmtPct(aRep.target_coverage, 0)}</div></div>
      <div><div class="stat-mini-label">${escHtml(t(lang, 'conf_empirical'))}</div><div class="stat-mini-val tabular" style="color:var(--verify);">${fmtPct(aRep.empirical_coverage)}</div></div>
      <div><div class="stat-mini-label">${escHtml(t(lang, 'conf_avg_sz'))}</div><div class="stat-mini-val tabular">${aRep.avg_set_size.toFixed(3)}</div></div>
      <div><div class="stat-mini-label">${escHtml(t(lang, 'conf_qhat'))}</div><div class="stat-mini-val tabular">${aRep.q_hat.toFixed(4)}</div></div>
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

function renderStressLiveStage() {
  const { stress, summary } = state;
  if (!stress || !summary) return;
  const vs = stress.visual_strip;
  const series = stress.corruptions[state.stressCorr];
  const sev = Math.max(0, Math.min(series.length - 1, state.stressSeverity));
  state.stressSeverity = sev;
  const pt = series[sev];
  const cleanPt = series[0];
  const dropPp = (pt.accuracy - cleanPt.accuracy) * 100;

  const corrLabel = state.stressCorr === 'fog_haze'
    ? t(lang, 'corr_fog')
    : state.stressCorr === 'brightness_drop'
      ? t(lang, 'corr_bright')
      : t(lang, 'corr_noise');
  const sevLbl = sev === 0 ? t(lang, 'sev_clean') : `S${sev}`;
  const clsLbl = classLabel(summary.dataset.class_labels, vs.class_name, lang);

  const slider = document.getElementById('stress-slider');
  if (slider) {
    slider.value = String(sev);
    slider.setAttribute('aria-label', t(lang, 'weather_live_aria'));
  }

  const liveImg = document.getElementById('stress-live-img');
  if (liveImg) {
    liveImg.src = vs.images[state.stressCorr][sev];
    liveImg.alt = `${clsLbl} · ${corrLabel} ${sevLbl} (${fmtPct(pt.accuracy, 1)})`;
  }

  const readoutEl = document.getElementById('stress-live-readout');
  if (readoutEl) {
    const dropTxt = sev === 0
      ? t(lang, 'sev_clean')
      : `${dropPp < 0 ? '−' : '+'}${fmtNum(Math.abs(dropPp), 1)} pp`;
    readoutEl.innerHTML = `
      <div>
        <div class="meta-k">${escHtml(t(lang, 'sm_acc'))}</div>
        <div class="meta-v tabular" style="color:${pt.accuracy < 0.8 ? 'var(--signal)' : 'var(--verify)'};">${fmtPct(pt.accuracy, 1)}</div>
      </div>
      <div>
        <div class="meta-k">${escHtml(t(lang, 'weather_drop_label'))}</div>
        <div class="meta-v tabular" style="color:${dropPp < -10 ? 'var(--signal)' : 'var(--ink)'};">${escHtml(dropTxt)}</div>
      </div>
      <div>
        <div class="meta-k">${escHtml(t(lang, 'sm_ece'))}</div>
        <div class="meta-v tabular">${fmtPct(pt.ece, 1)}</div>
      </div>
      <div>
        <div class="meta-k">${escHtml(t(lang, 'sm_cov'))}</div>
        <div class="meta-v tabular">${fmtPct(pt.conformal_05_coverage, 1)}</div>
      </div>
    `;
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
      const isActive = idx === state.stressSeverity;
      return `
        <button type="button" class="stress-frame ${isDrop ? 'is-drop' : ''} ${isActive ? 'is-active' : ''}" data-stress-sev="${idx}" aria-pressed="${isActive}" aria-label="${escHtml(t(lang, 'stress_tile_aria', { corr: corrLabel, sev: sevLbl, acc: fmtPct(pt.accuracy, 1) }))}">
          <img src="${escHtml(src)}" alt="${escHtml(`${clsLbl} · ${corrLabel} ${sevLbl}`)}" loading="lazy" />
          <span class="stress-frame-cap">
            <span>${escHtml(sevLbl)}</span>
            <span class="tabular" style="${isDrop ? 'color:var(--signal);font-weight:600;' : ''}">${fmtPct(pt.accuracy, 1)}</span>
          </span>
        </button>`;
    }).join('');

    stripGridEl.querySelectorAll('[data-stress-sev]').forEach((frame) => {
      frame.addEventListener('click', () => {
        state.stressSeverity = Number(frame.dataset.stressSev);
        renderStress();
      });
    });
  }

  renderStressLiveStage();
  renderStressChart(
    document.getElementById('stress-chart'),
    stress,
    state.stressMetric,
    lang,
    state.stressCorr,
    state.stressSeverity,
    (corr, sev) => {
      state.stressCorr = corr;
      state.stressSeverity = sev;
      document.querySelectorAll('#stress-corr-switch [data-corr]').forEach((b) => {
        const active = b.dataset.corr === corr;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderStress();
    },
  );

  const tableWrapEl = document.getElementById('stress-table-wrap');
  if (tableWrapEl) {
    tableWrapEl.innerHTML = `
      <table class="audit-table">
        <thead>
          <tr>
            <th>${escHtml(t(lang, 'severity'))}</th>
            <th>${escHtml(t(lang, 'th_params'))}</th>
            <th>${escHtml(t(lang, 'sm_acc'))}</th>
            <th>${escHtml(t(lang, 'sm_f1'))}</th>
            <th>${escHtml(t(lang, 'sm_ece'))}</th>
            <th>${escHtml(t(lang, 'sm_cov'))}</th>
            <th>${escHtml(t(lang, 'sm_size'))}</th>
          </tr>
        </thead>
        <tbody>
          ${series.map((pt) => `
            <tr>
              <td style="text-align:left;" class="mono">${escHtml(pt.severity === 0 ? t(lang, 'sev_clean') : `S${pt.severity}`)}</td>
              <td class="mono" style="color:var(--ink-faint);">${escHtml(pt.severity === 0 ? t(lang, 'stress_clean_param') : pt.param_label)}</td>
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
    const standardLimits = [1, 2, 3].map((idx) => (
      `<li><strong>${escHtml(t(lang, `lim_${idx}_title`))}</strong> ${escHtml(t(lang, `lim_${idx}_body`))}</li>`
    ));
    standardLimits.push(
      `<li><strong>${escHtml(t(lang, 'lim_saturation_title'))}</strong> ${escHtml(t(lang, 'lim_saturation_body'))}</li>`,
    );
    limListEl.innerHTML = standardLimits.join('');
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

  const linksEl = document.getElementById('method-links');
  if (linksEl) {
    linksEl.innerHTML = `
      <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">${escHtml(t(lang, 'link_repo'))} ↗</a>
      <a href="${NOTEBOOK_URL}" target="_blank" rel="noopener noreferrer">${escHtml(t(lang, 'link_notebook'))} ↗</a>
    `;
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
  if (guessCtrl) guessCtrl.render();
  if (galleryCtrl) galleryCtrl.render();
  renderCalibrationAndConformal();
  renderStress();
  renderMethodology();
}

// 5-Tab Workspace & Sub-view State Machine
let activeTab = 'overview';
let samplesSubView = 'gallery'; // 'gallery' | 'guess'
let trustSubView = 'trust'; // 'trust' | 'weather'

const TAB_DEFAULT_HASH = {
  overview: '#overview',
  errors: '#confusion',
  samples: '#gallery',
  'trust-weather': '#calibration',
  limits: '#methodology',
};

function setSamplesSubView(sub, { updateHash = true } = {}) {
  samplesSubView = sub === 'guess' ? 'guess' : 'gallery';
  const galPanel = document.getElementById('samples-gallery-view');
  const guessPanel = document.getElementById('guess-game');
  if (galPanel) galPanel.hidden = samplesSubView !== 'gallery';
  if (guessPanel) guessPanel.hidden = samplesSubView !== 'guess';

  document.querySelectorAll('[data-samples-sub]').forEach((btn) => {
    const isAct = btn.dataset.samplesSub === samplesSubView;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
    btn.setAttribute('tabindex', isAct ? '0' : '-1');
  });

  if (updateHash && activeTab === 'samples') {
    if (samplesSubView === 'guess') {
      replaceHashQuietly('#guess-game');
    } else if (galleryCtrl && galleryCtrl.getSelectedId()) {
      replaceHashQuietly(`#gallery?tile=${encodeURIComponent(galleryCtrl.getSelectedId())}`);
    } else {
      replaceHashQuietly('#gallery');
    }
  }
}

function setTrustSubView(sub, { updateHash = true } = {}) {
  trustSubView = sub === 'weather' ? 'weather' : 'trust';
  const trustPanel = document.getElementById('trust-subview');
  const weatherPanel = document.getElementById('stress');
  if (trustPanel) trustPanel.hidden = trustSubView !== 'trust';
  if (weatherPanel) weatherPanel.hidden = trustSubView !== 'weather';

  document.querySelectorAll('[data-trust-sub]').forEach((btn) => {
    const isAct = btn.dataset.trustSub === trustSubView;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
    btn.setAttribute('tabindex', isAct ? '0' : '-1');
  });

  if (updateHash && activeTab === 'trust-weather') {
    replaceHashQuietly(trustSubView === 'weather' ? '#stress' : '#calibration');
  }
}

function setActiveTab(tabKey, { subView = null, updateHash = true, scrollTop = false } = {}) {
  const valid = ['overview', 'errors', 'samples', 'trust-weather', 'limits'];
  activeTab = valid.includes(tabKey) ? tabKey : 'overview';

  document.querySelectorAll('.workspace-panel[data-panel]').forEach((sec) => {
    const isAct = sec.dataset.panel === activeTab;
    sec.hidden = !isAct;
    sec.classList.toggle('is-active', isAct);
  });

  document.querySelectorAll('.topnav [data-tab]').forEach((tabBtn) => {
    const isAct = tabBtn.dataset.tab === activeTab;
    tabBtn.classList.toggle('is-active', isAct);
    tabBtn.setAttribute('aria-selected', String(isAct));
    tabBtn.setAttribute('tabindex', isAct ? '0' : '-1');
  });

  if (activeTab === 'samples' && subView) {
    setSamplesSubView(subView, { updateHash: false });
  } else if (activeTab === 'trust-weather' && subView) {
    setTrustSubView(subView, { updateHash: false });
  }

  if (updateHash) {
    if (activeTab === 'errors' && cmCtrl && cmCtrl.getSelectedPair()) {
      const p = cmCtrl.getSelectedPair();
      replaceHashQuietly(`#confusion?pair=${encodeURIComponent(p.trueClass)}:${encodeURIComponent(p.predClass)}`);
    } else if (activeTab === 'samples' && samplesSubView === 'guess') {
      replaceHashQuietly('#guess-game');
    } else if (activeTab === 'samples' && galleryCtrl && galleryCtrl.getSelectedId()) {
      replaceHashQuietly(`#gallery?tile=${encodeURIComponent(galleryCtrl.getSelectedId())}`);
    } else if (activeTab === 'trust-weather' && trustSubView === 'weather') {
      replaceHashQuietly('#stress');
    } else {
      replaceHashQuietly(TAB_DEFAULT_HASH[activeTab] || '#overview');
    }
  }

  if (scrollTop) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// A6 Deep Linking helpers
function replaceHashQuietly(hash) {
  try {
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  } catch (_) {}
}

function applyHashDeepLink({ scroll = true } = {}) {
  const raw = window.location.hash || '';
  if (!raw || raw === '#') {
    setActiveTab('overview', { updateHash: false });
    return;
  }
  const [secPart, queryPart = ''] = raw.slice(1).split('?');
  const params = new URLSearchParams(queryPart);

  if (secPart === 'confusion') {
    setActiveTab('errors', { updateHash: false });
    const pair = params.get('pair');
    if (pair && cmCtrl) {
      const [trueCls, predCls] = pair.split(':');
      if (trueCls && predCls) cmCtrl.selectPair(decodeURIComponent(trueCls), decodeURIComponent(predCls));
    }
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (secPart === 'guess-game') {
    setActiveTab('samples', { subView: 'guess', updateHash: false });
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (secPart === 'gallery') {
    setActiveTab('samples', { subView: 'gallery', updateHash: false });
    const tile = params.get('tile');
    if (tile && galleryCtrl && state.samples) {
      const decoded = decodeURIComponent(tile);
      if (state.samples.samples.some((s) => s.image_id === decoded)) {
        galleryCtrl.selectSampleById(decoded, { silent: true });
      }
    }
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (secPart === 'stress') {
    setActiveTab('trust-weather', { subView: 'weather', updateHash: false });
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (secPart === 'calibration' || secPart === 'conformal-panel') {
    setActiveTab('trust-weather', { subView: 'trust', updateHash: false });
    if (scroll && secPart === 'conformal-panel') {
      const el = document.getElementById('conformal-panel');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    } else if (scroll) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  if (secPart === 'methodology') {
    setActiveTab('limits', { updateHash: false });
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  setActiveTab('overview', { updateHash: false });
  if (scroll && secPart === 'per-class-panel') {
    const el = document.getElementById('per-class-panel');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  } else if (scroll) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function buildShareUrl(baseHash) {
  const base = window.location.href.split('#')[0];
  let hash = baseHash;
  if (baseHash === '#confusion' && cmCtrl) {
    const pair = cmCtrl.getSelectedPair();
    if (pair) {
      hash = `#confusion?pair=${encodeURIComponent(pair.trueClass)}:${encodeURIComponent(pair.predClass)}`;
    }
  } else if (baseHash === '#gallery' && galleryCtrl) {
    const tid = galleryCtrl.getSelectedId();
    if (tid) {
      hash = `#gallery?tile=${encodeURIComponent(tid)}`;
    }
  }
  return `${base}${hash}`;
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {}
  document.body.removeChild(ta);
  return ok;
}

function bindEvents() {
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const next = theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch (_) {}
      applyTheme(next);
    });
  }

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

  const stressSlider = document.getElementById('stress-slider');
  if (stressSlider) {
    stressSlider.addEventListener('input', (ev) => {
      state.stressSeverity = Number(ev.target.value);
      renderStress();
    });
  }

  // A6 Copy link buttons
  document.querySelectorAll('.copy-link-btn[data-copy-link]').forEach((btn) => {
    let resetTimer = null;
    btn.addEventListener('click', async () => {
      const url = buildShareUrl(btn.dataset.copyLink);
      await copyText(url);
      btn.classList.add('is-copied');
      btn.textContent = t(lang, 'copied_link');
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        btn.classList.remove('is-copied');
        btn.textContent = t(lang, 'copy_link');
      }, 1800);
    });
  });

  window.addEventListener('hashchange', () => {
    if (state.summary) applyHashDeepLink({ scroll: true });
  });

  // Portfolio embed visibility protocol support
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.type !== 'portfolio-embed-visibility') return;
    document.documentElement.classList.toggle('is-embed-hidden', !d.visible);
  });

  // Wire 5-tab topbar with WAI-ARIA Arrow/Home/End keyboard navigation
  const tabBtns = Array.from(document.querySelectorAll('.topnav [data-tab]'));
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      setActiveTab(btn.dataset.tab, { updateHash: true, scrollTop: true });
    });
    btn.addEventListener('keydown', (ev) => {
      let nextIdx = idx;
      if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % tabBtns.length;
      else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + tabBtns.length) % tabBtns.length;
      else if (ev.key === 'Home') nextIdx = 0;
      else if (ev.key === 'End') nextIdx = tabBtns.length - 1;
      else return;
      ev.preventDefault();
      const target = tabBtns[nextIdx];
      target.focus();
      setActiveTab(target.dataset.tab, { updateHash: true, scrollTop: true });
    });
  });

  // Wire brand + hero CTA jumps
  document.querySelectorAll('[data-tab-jump]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if (el.tagName === 'A') ev.preventDefault();
      setActiveTab(el.dataset.tabJump, {
        subView: el.dataset.subJump || null,
        updateHash: true,
        scrollTop: true,
      });
    });
  });

  // Wire Samples sub-view switcher (Gallery / Guess First)
  const samplesSubBtns = Array.from(document.querySelectorAll('[data-samples-sub]'));
  samplesSubBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => setSamplesSubView(btn.dataset.samplesSub));
    btn.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const next = samplesSubBtns[(idx + 1) % samplesSubBtns.length];
      next.focus();
      setSamplesSubView(next.dataset.samplesSub);
    });
  });

  // Wire Trust & Weather sub-view switcher
  const trustSubBtns = Array.from(document.querySelectorAll('[data-trust-sub]'));
  trustSubBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => setTrustSubView(btn.dataset.trustSub));
    btn.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const next = trustSubBtns[(idx + 1) % trustSubBtns.length];
      next.focus();
      setTrustSubView(next.dataset.trustSub);
    });
  });
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function setLoadingUI(isLoading) {
  const appRoot = document.getElementById('app-root');
  const loadingBanner = document.getElementById('loading-banner');
  if (appRoot) appRoot.classList.toggle('is-loading', isLoading);
  if (loadingBanner) loadingBanner.hidden = !isLoading;
}

async function loadAuditData() {
  const errBox = document.getElementById('error-container');
  if (errBox) {
    errBox.hidden = true;
    errBox.innerHTML = '';
  }
  setLoadingUI(true);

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

    galleryCtrl = createGalleryController({
      samplesData: samples,
      onTileChange: (tileId) => {
        if (activeTab === 'samples' && samplesSubView === 'gallery') {
          replaceHashQuietly(`#gallery?tile=${encodeURIComponent(tileId)}`);
        }
      },
      getLang: () => lang,
    });
    cmCtrl = createConfusionMatrixController({
      cmData: cm,
      samplesData: samples,
      onSelectSample: (sid) => {
        setActiveTab('samples', { subView: 'gallery', updateHash: false });
        galleryCtrl.selectSampleById(sid);
        replaceHashQuietly(`#gallery?tile=${encodeURIComponent(sid)}`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      onPairChange: (trueCls, predCls) => {
        if (activeTab === 'errors') {
          replaceHashQuietly(`#confusion?pair=${encodeURIComponent(trueCls)}:${encodeURIComponent(predCls)}`);
        }
      },
      getLang: () => lang,
    });
    guessCtrl = createGuessGameController({
      samplesData: samples,
      onInspectSample: (sid) => {
        setActiveTab('samples', { subView: 'gallery', updateHash: false });
        galleryCtrl.selectSampleById(sid);
        replaceHashQuietly(`#gallery?tile=${encodeURIComponent(sid)}`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      getLang: () => lang,
    });

    setLoadingUI(false);
    renderAll();
    applyHashDeepLink({ scroll: true });
  } catch (err) {
    setLoadingUI(false);
    if (errBox) {
      errBox.hidden = false;
      errBox.innerHTML = `
        <div class="error-banner" role="alert">
          <strong>${escHtml(t(lang, 'err_title'))}</strong>
          <p style="margin:6px 0 10px;">${escHtml(t(lang, 'err_body'))} <span class="mono">(${escHtml(String(err.message))})</span></p>
          <button type="button" class="toggle-btn" id="retry-load-btn">${escHtml(t(lang, 'retry_btn'))}</button>
        </div>`;
      const retryBtn = document.getElementById('retry-load-btn');
      if (retryBtn) retryBtn.addEventListener('click', () => loadAuditData());
    }
  }
}

function init() {
  initGlossaryPopover(() => lang);
  applyStaticI18n();
  bindEvents();
  loadAuditData();
}

init();
