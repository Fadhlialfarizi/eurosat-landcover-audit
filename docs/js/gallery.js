// Curated Audit Gallery & Grad-CAM Probability Inspector (A2 + A6)

import { termHelpBtn } from './glossary.js';
import { classLabel, t } from './i18n.js';

function escHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function createGalleryController({ samplesData, onTileChange, getLang }) {
  const statusGroup = document.getElementById('gal-status-filter');
  const classSelect = document.getElementById('gal-class-filter');
  const searchInput = document.getElementById('gal-search');
  const countEl = document.getElementById('gal-count');
  const gridEl = document.getElementById('sample-grid');
  const inspBodyEl = document.getElementById('gradcam-inspector-body');

  let statusFilter = 'all';
  let classFilter = 'all';
  let query = '';
  let camOpacity = 65;
  let showCam = true;
  let sideBySide = false;
  let showAllProbs = false;
  let selectedId = null;

  function filteredSamples() {
    const q = query.trim().toLowerCase();
    return samplesData.samples.filter((s) => {
      if (statusFilter === 'misclassified' && s.is_correct) return false;
      if (statusFilter === 'correct' && !s.is_correct) return false;
      if (statusFilter === 'uncertain' && s.conformal_05_size === 1) return false;
      if (classFilter !== 'all' && s.true_class !== classFilter) return false;
      if (q && !s.image_id.toLowerCase().includes(q) && !s.true_class.toLowerCase().includes(q) && !s.pred_class.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function renderInspector(sample) {
    if (!inspBodyEl) return;
    const lang = getLang();
    if (!sample) {
      inspBodyEl.innerHTML = `<p class="empty-state">${escHtml(t(lang, 'cm_no_samples'))}</p>`;
      return;
    }

    const tLbl = classLabel(samplesData.class_labels, sample.true_class, lang);
    const pLbl = classLabel(samplesData.class_labels, sample.pred_class, lang);
    const confPct = (sample.confidence * 100).toFixed(1);
    const tileAlt = t(lang, 'tile_alt', { true: tLbl, pred: pLbl, conf: confPct });
    const sortedProbs = sample.probs
      .map((p, idx) => ({ idx, name: samplesData.classes[idx], p }))
      .sort((a, b) => b.p - a.p);
    const visibleProbs = showAllProbs ? sortedProbs : sortedProbs.slice(0, 3);
    const overlayStyle = showCam
      ? `opacity:${(camOpacity / 100).toFixed(2)};`
      : 'opacity:0;visibility:hidden;';

    const statusBadge = sample.is_correct
      ? `<span class="status-dot ok" aria-hidden="true"></span>${escHtml(t(lang, 'status_correct'))}`
      : `<span class="status-dot wrong" aria-hidden="true"></span>${escHtml(t(lang, 'status_wrong'))}`;

    const stageHtml = sideBySide
      ? `
        <div class="cam-stage is-side-by-side">
          <div class="cam-box">
            <img class="tile-orig" src="${escHtml(sample.orig_url)}" alt="${escHtml(tileAlt)}" />
            <span class="cam-caption mono">${escHtml(t(lang, 'cam_orig_cap'))}</span>
          </div>
          <div class="cam-box">
            <img class="tile-orig" src="${escHtml(sample.orig_url)}" alt="${escHtml(tileAlt)}" />
            <img id="cam-overlay-img" src="${escHtml(sample.cam_url)}" alt="${escHtml(`${sample.image_id} ${t(lang, 'cam_heat_cap')}`)}" style="${overlayStyle}" />
            <span class="cam-caption mono">${escHtml(t(lang, 'cam_heat_cap'))}</span>
          </div>
        </div>`
      : `
        <div class="cam-stage">
          <div class="cam-box">
            <img class="tile-orig" src="${escHtml(sample.orig_url)}" alt="${escHtml(tileAlt)}" />
            <img id="cam-overlay-img" src="${escHtml(sample.cam_url)}" alt="${escHtml(`${sample.image_id} ${t(lang, 'cam_heat_cap')}`)}" style="${overlayStyle}" />
          </div>
        </div>`;

    const c05Html = sample.conformal_05
      .map((c) => `<span class="conformal-pill" style="border-color:var(--verify);background:var(--verify-soft);color:var(--ink);">${escHtml(classLabel(samplesData.class_labels, c, lang))}</span>`)
      .join('');
    const c10Html = sample.conformal_10
      .map((c) => `<span class="conformal-pill" style="border-color:var(--border-strong);background:var(--surface-recessed);color:var(--ink);">${escHtml(classLabel(samplesData.class_labels, c, lang))}</span>`)
      .join('');

    const emptyHtml = `<span style="font-size:0.74rem;color:var(--signal);font-weight:500;">${escHtml(t(lang, 'cam_empty_set'))}</span>`;

    inspBodyEl.innerHTML = `
      <div class="panel-head" style="margin-bottom:10px;">
        <h3 style="font-size:0.95rem;display:inline-flex;align-items:center;gap:7px;"><span class="cls-dot" style="background:var(--cls-${sample.true_idx});" aria-hidden="true"></span><span>${escHtml(tLbl)}</span></h3>
        <span style="font-size:0.76rem;color:var(--ink-muted);display:inline-flex;align-items:center;gap:6px;">${statusBadge}</span>
      </div>
      ${stageHtml}
      <div class="mono" style="font-size:0.68rem;color:var(--ink-faint);margin-top:6px;">${escHtml(`${sample.image_id} · ${tLbl} · ${pLbl} · ${confPct}%`)}</div>
      <div class="cam-controls">
        <button type="button" class="seg-btn ${showCam ? 'is-active' : ''}" aria-pressed="${showCam}" id="cam-toggle-btn">${escHtml(t(lang, showCam ? 'cam_toggle_on' : 'cam_toggle_off'))}</button>
        ${termHelpBtn('gradcam', lang)}
        <label for="cam-slider">${escHtml(t(lang, 'cam_opacity'))}</label>
        <input type="range" id="cam-slider" min="0" max="100" value="${camOpacity}" ${showCam ? '' : 'disabled'} />
        <span class="mono tabular" id="cam-slider-val">${showCam ? `${camOpacity}%` : '0%'}</span>
        <button type="button" class="seg-btn ${sideBySide ? 'is-active' : ''}" aria-pressed="${sideBySide}" id="cam-mode-btn">${escHtml(sideBySide ? t(lang, 'cam_stack') : t(lang, 'cam_side'))}</button>
      </div>
      <div class="inspector-meta-grid">
        <div>
          <span class="meta-k">${escHtml(t(lang, 'cm_true'))}</span>
          <span class="meta-v" style="display:inline-flex;align-items:center;gap:6px;color:var(--ink);"><span class="cls-dot" style="background:var(--cls-${sample.true_idx});" aria-hidden="true"></span>${escHtml(tLbl)}</span>
        </div>
        <div>
          <span class="meta-k">${escHtml(t(lang, 'cm_pred'))}</span>
          <span class="meta-v" style="display:inline-flex;align-items:center;gap:6px;color:${sample.is_correct ? 'var(--verify)' : 'var(--signal)'};"><span class="cls-dot" style="background:var(--cls-${sample.pred_idx});" aria-hidden="true"></span>${escHtml(pLbl)} (${confPct}%)</span>
        </div>
      </div>
      <div style="margin-bottom:12px;">
        <div style="font-size:0.73rem;color:var(--ink-faint);margin-bottom:4px;display:inline-flex;align-items:center;gap:4px;" title="${escHtml(t(lang, 'cam_set_tooltip', { alpha: '0.05', size: sample.conformal_05_size }))}">
          <span>${escHtml(t(lang, 'cam_conformal_title'))} · ${escHtml(t(lang, 'cam_set_meta', { pct: '95', mark: sample.conformal_05_covered ? '✓' : '✗' }))}</span>
          ${termHelpBtn('unsure', lang)}
        </div>
        <div>${c05Html || emptyHtml}</div>
        <div style="font-size:0.73rem;color:var(--ink-faint);margin:7px 0 4px;" title="${escHtml(t(lang, 'cam_set_tooltip', { alpha: '0.10', size: sample.conformal_10_size }))}">${escHtml(t(lang, 'cam_set_meta', { pct: '90', mark: sample.conformal_10_covered ? '✓' : '✗' }))}</div>
        <div>${c10Html || emptyHtml}</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
        <span style="font-size:0.74rem;font-weight:600;color:var(--ink-muted);">${escHtml(t(lang, showAllProbs ? 'cam_probs_title' : 'prob_top3_title'))}</span>
        <button type="button" class="toggle-btn" id="prob-expand-btn" aria-expanded="${showAllProbs}" style="height:26px;font-size:0.7rem;">${escHtml(t(lang, showAllProbs ? 'prob_show_top3' : 'prob_show_all'))}</button>
      </div>
      <div class="prob-list">
        ${visibleProbs.map((item) => {
          const isTrue = item.idx === sample.true_idx;
          const isPred = item.idx === sample.pred_idx;
          const inSet = sample.conformal_05.includes(item.name);
          const pct = Math.max(0.4, item.p * 100);
          return `
            <div class="prob-row ${isTrue ? 'is-true' : ''} ${isPred ? 'is-pred' : ''}">
              <span class="prob-name" title="${escHtml(classLabel(samplesData.class_labels, item.name, lang))}">${inSet ? '● ' : ''}${escHtml(classLabel(samplesData.class_labels, item.name, lang))}</span>
              <span class="prob-track"><span class="prob-fill" style="display:block;width:${pct.toFixed(2)}%;background:var(--cls-${item.idx});"></span></span>
              <span class="prob-val tabular">${(item.p * 100).toFixed(1)}%</span>
            </div>`;
        }).join('')}
      </div>
    `;

    const toggleCamBtn = document.getElementById('cam-toggle-btn');
    if (toggleCamBtn) {
      toggleCamBtn.addEventListener('click', () => {
        showCam = !showCam;
        renderInspector(sample);
      });
    }

    const slider = document.getElementById('cam-slider');
    const sliderVal = document.getElementById('cam-slider-val');
    if (slider) {
      slider.addEventListener('input', () => {
        camOpacity = Number(slider.value);
        if (camOpacity > 0 && !showCam) showCam = true;
        if (sliderVal) sliderVal.textContent = `${camOpacity}%`;
        const ov = document.getElementById('cam-overlay-img');
        if (ov) {
          ov.style.opacity = (camOpacity / 100).toFixed(2);
          ov.style.visibility = showCam ? 'visible' : 'hidden';
        } else {
          renderInspector(sample);
        }
      });
    }

    const modeBtn = document.getElementById('cam-mode-btn');
    if (modeBtn) {
      modeBtn.addEventListener('click', () => {
        sideBySide = !sideBySide;
        renderInspector(sample);
      });
    }

    const expandBtn = document.getElementById('prob-expand-btn');
    if (expandBtn) {
      expandBtn.addEventListener('click', () => {
        showAllProbs = !showAllProbs;
        renderInspector(sample);
      });
    }
  }

  function populateClassFilter() {
    if (!classSelect) return;
    const lang = getLang();
    const current = classFilter;
    classSelect.innerHTML = `<option value="all">${escHtml(t(lang, 'flt_all_classes'))}</option>` +
      samplesData.classes.map((c) => `<option value="${escHtml(c)}">${escHtml(classLabel(samplesData.class_labels, c, lang))}</option>`).join('');
    classSelect.value = current;
  }

  function render() {
    if (!gridEl || !countEl) return;
    const lang = getLang();
    populateClassFilter();
    const list = filteredSamples();
    countEl.textContent = t(lang, 'showing_n', { n: list.length, total: samplesData.exported_count });

    if (!selectedId || !list.some((s) => s.image_id === selectedId)) {
      selectedId = list.length > 0 ? list[0].image_id : null;
    }

    if (list.length === 0) {
      gridEl.innerHTML = `<div class="empty-state" style="grid-column:1 / -1;">${escHtml(t(lang, 'cm_no_samples'))}</div>`;
      renderInspector(null);
      return;
    }

    gridEl.innerHTML = list.map((s) => {
      const sel = s.image_id === selectedId;
      const isUnsure = s.conformal_05_size !== 1;
      const dotCls = !s.is_correct ? 'wrong' : (isUnsure ? 'unc' : 'ok');
      const tLbl = classLabel(samplesData.class_labels, s.true_class, lang);
      const pLbl = classLabel(samplesData.class_labels, s.pred_class, lang);
      const confPct = (s.confidence * 100).toFixed(1);
      const alt = t(lang, 'tile_alt', { true: tLbl, pred: pLbl, conf: confPct });
      const subText = s.is_correct ? `${(s.confidence * 100).toFixed(0)}%` : `→ ${pLbl}`;
      const badgeHtml = isUnsure
        ? `<span class="sample-badge is-unsure">${escHtml(t(lang, 'status_uncertain'))}</span>`
        : '';

      return `
        <button type="button" class="sample-card ${sel ? 'is-selected' : ''} ${s.is_correct ? '' : 'is-wrong'}" style="--tile-cls:var(--cls-${s.true_idx});" data-sid="${escHtml(s.image_id)}" aria-pressed="${sel}">
          <img src="${escHtml(s.orig_url)}" alt="${escHtml(alt)}" loading="lazy" />
          <div class="sample-card-meta">
            <div class="sample-card-title"><span class="status-dot ${dotCls}" aria-hidden="true"></span><span>${escHtml(tLbl)}</span></div>
            <div class="sample-card-sub"><span class="tabular">${escHtml(subText)}</span>${badgeHtml}</div>
          </div>
        </button>`;
    }).join('');

    gridEl.querySelectorAll('[data-sid]').forEach((card) => {
      card.addEventListener('click', () => {
        selectedId = card.dataset.sid;
        gridEl.querySelectorAll('.sample-card').forEach((node) => {
          const isSel = node.dataset.sid === selectedId;
          node.classList.toggle('is-selected', isSel);
          node.setAttribute('aria-pressed', String(isSel));
        });
        const found = samplesData.samples.find((s) => s.image_id === selectedId);
        renderInspector(found);
        if (typeof onTileChange === 'function' && selectedId) onTileChange(selectedId);
      });
    });

    const found = samplesData.samples.find((s) => s.image_id === selectedId);
    renderInspector(found);
  }

  // Bind filter controls
  if (statusGroup) {
    statusGroup.querySelectorAll('[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statusFilter = btn.dataset.status;
        statusGroup.querySelectorAll('[data-status]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        render();
      });
    });
  }
  if (classSelect) {
    classSelect.addEventListener('change', () => {
      classFilter = classSelect.value;
      render();
    });
  }
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      query = searchInput.value;
      render();
    });
  }

  function selectSampleById(id, { silent = false } = {}) {
    statusFilter = 'all';
    classFilter = 'all';
    query = '';
    if (searchInput) searchInput.value = '';
    if (statusGroup) {
      statusGroup.querySelectorAll('[data-status]').forEach((b) => {
        const active = b.dataset.status === 'all';
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }
    selectedId = id;
    render();
    if (!silent && typeof onTileChange === 'function' && id) onTileChange(id);
  }

  function filterByClass(className) {
    statusFilter = 'all';
    classFilter = className || 'all';
    query = '';
    if (searchInput) searchInput.value = '';
    if (statusGroup) {
      statusGroup.querySelectorAll('[data-status]').forEach((b) => {
        const active = b.dataset.status === 'all';
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }
    if (classSelect) classSelect.value = classFilter;
    selectedId = null;
    render();
  }

  return { render, selectSampleById, filterByClass, getSelectedId: () => selectedId };
}
