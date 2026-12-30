// Curated Audit Gallery & Grad-CAM Probability Inspector

import { classLabel, t } from './i18n.js';

export function createGalleryController({ samplesData, getLang }) {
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
  let sideBySide = false;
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
      inspBodyEl.innerHTML = `<p class="empty-state">${t(lang, 'cm_no_samples')}</p>`;
      return;
    }

    const tLbl = classLabel(samplesData.class_labels, sample.true_class, lang);
    const pLbl = classLabel(samplesData.class_labels, sample.pred_class, lang);
    const sortedProbs = sample.probs
      .map((p, idx) => ({ idx, name: samplesData.classes[idx], p }))
      .sort((a, b) => b.p - a.p);

    const statusBadge = sample.is_correct
      ? `<span class="status-dot ok" aria-hidden="true"></span>${t(lang, 'status_correct')}`
      : `<span class="status-dot wrong" aria-hidden="true"></span>${t(lang, 'status_wrong')}`;

    const stageHtml = sideBySide
      ? `
        <div class="cam-stage is-side-by-side">
          <div class="cam-box">
            <img src="${sample.orig_url}" alt="${sample.image_id} ${t(lang, 'cam_orig_cap')}" />
            <span class="cam-caption">${t(lang, 'cam_orig_cap')}</span>
          </div>
          <div class="cam-box">
            <img src="${sample.orig_url}" alt="${sample.image_id} ${t(lang, 'cam_orig_cap')}" />
            <img src="${sample.cam_url}" alt="${sample.image_id} ${t(lang, 'cam_heat_cap')}" style="opacity:${(camOpacity / 100).toFixed(2)};" />
            <span class="cam-caption">${t(lang, 'cam_heat_cap')}</span>
          </div>
        </div>`
      : `
        <div class="cam-stage">
          <div class="cam-box">
            <img src="${sample.orig_url}" alt="${sample.image_id} ${t(lang, 'cam_orig_cap')}" />
            <img id="cam-overlay-img" src="${sample.cam_url}" alt="${sample.image_id} ${t(lang, 'cam_heat_cap')}" style="opacity:${(camOpacity / 100).toFixed(2)};" />
            <span class="cam-caption">${sample.image_id}</span>
          </div>
        </div>`;

    const c05Html = sample.conformal_05
      .map((c) => `<span class="conformal-pill" style="border-color:var(--verify);background:var(--verify-soft);color:var(--ink);">${classLabel(samplesData.class_labels, c, lang)}</span>`)
      .join('');
    const c10Html = sample.conformal_10
      .map((c) => `<span class="conformal-pill" style="border-color:var(--border-strong);background:var(--surface-recessed);color:var(--ink);">${classLabel(samplesData.class_labels, c, lang)}</span>`)
      .join('');

    const emptyHtml = `<span style="font-size:0.74rem;color:var(--signal);font-weight:500;">${t(lang, 'cam_empty_set')}</span>`;

    inspBodyEl.innerHTML = `
      <div class="panel-head" style="margin-bottom:10px;">
        <h3 class="mono" style="font-size:0.86rem;">${sample.image_id}</h3>
        <span style="font-size:0.76rem;color:var(--ink-muted);display:inline-flex;align-items:center;gap:6px;">${statusBadge}</span>
      </div>
      ${stageHtml}
      <div class="cam-controls">
        <label for="cam-slider">${t(lang, 'cam_opacity')}</label>
        <input type="range" id="cam-slider" min="0" max="100" value="${camOpacity}" />
        <span class="mono tabular" id="cam-slider-val">${camOpacity}%</span>
        <button type="button" class="seg-btn ${sideBySide ? 'is-active' : ''}" aria-pressed="${sideBySide}" id="cam-mode-btn">${sideBySide ? t(lang, 'cam_stack') : t(lang, 'cam_side')}</button>
      </div>
      <div class="inspector-meta-grid">
        <div>
          <span class="meta-k">${t(lang, 'cm_true')}</span>
          <span class="meta-v" style="color:var(--verify);">${tLbl}</span>
        </div>
        <div>
          <span class="meta-k">${t(lang, 'cm_pred')}</span>
          <span class="meta-v" style="color:${sample.is_correct ? 'var(--verify)' : 'var(--signal)'};">${pLbl} (${(sample.confidence * 100).toFixed(1)}%)</span>
        </div>
      </div>
      <div style="margin-bottom:12px;">
        <div style="font-size:0.73rem;color:var(--ink-faint);margin-bottom:4px;" title="${t(lang, 'cam_set_tooltip', { alpha: '0.05', size: sample.conformal_05_size })}">${t(lang, 'cam_conformal_title')} · ${t(lang, 'cam_set_meta', { pct: '95', mark: sample.conformal_05_covered ? '✓' : '✗' })}</div>
        <div>${c05Html || emptyHtml}</div>
        <div style="font-size:0.73rem;color:var(--ink-faint);margin:7px 0 4px;" title="${t(lang, 'cam_set_tooltip', { alpha: '0.10', size: sample.conformal_10_size })}">${t(lang, 'cam_set_meta', { pct: '90', mark: sample.conformal_10_covered ? '✓' : '✗' })}</div>
        <div>${c10Html || emptyHtml}</div>
      </div>
      <div style="font-size:0.74rem;font-weight:600;color:var(--ink-muted);margin-bottom:6px;">${t(lang, 'cam_probs_title')}</div>
      <div class="prob-list">
        ${sortedProbs.map((item) => {
          const isTrue = item.idx === sample.true_idx;
          const isPred = item.idx === sample.pred_idx;
          const inSet = sample.conformal_05.includes(item.name);
          const pct = Math.max(0.4, item.p * 100);
          return `
            <div class="prob-row ${isTrue ? 'is-true' : ''} ${isPred ? 'is-pred' : ''}">
              <span class="prob-name" title="${classLabel(samplesData.class_labels, item.name, lang)}">${inSet ? '● ' : ''}${classLabel(samplesData.class_labels, item.name, lang)}</span>
              <span class="prob-track"><span class="prob-fill" style="display:block;width:${pct.toFixed(2)}%;"></span></span>
              <span class="prob-val tabular">${(item.p * 100).toFixed(1)}%</span>
            </div>`;
        }).join('')}
      </div>
    `;

    const slider = document.getElementById('cam-slider');
    const sliderVal = document.getElementById('cam-slider-val');
    if (slider) {
      slider.addEventListener('input', () => {
        camOpacity = Number(slider.value);
        if (sliderVal) sliderVal.textContent = `${camOpacity}%`;
        const ov = document.getElementById('cam-overlay-img');
        if (ov) {
          ov.style.opacity = (camOpacity / 100).toFixed(2);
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
  }

  function populateClassFilter() {
    if (!classSelect) return;
    const lang = getLang();
    const current = classFilter;
    classSelect.innerHTML = `<option value="all">${t(lang, 'flt_all_classes')}</option>` +
      samplesData.classes.map((c) => `<option value="${c}">${classLabel(samplesData.class_labels, c, lang)}</option>`).join('');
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
      gridEl.innerHTML = `<div class="empty-state" style="grid-column:1 / -1;">${t(lang, 'cm_no_samples')}</div>`;
      renderInspector(null);
      return;
    }

    gridEl.innerHTML = list.map((s) => {
      const sel = s.image_id === selectedId;
      const isUnsure = s.conformal_05_size !== 1;
      const dotCls = !s.is_correct ? 'wrong' : (isUnsure ? 'unc' : 'ok');
      const tLbl = classLabel(samplesData.class_labels, s.true_class, lang);
      const pLbl = classLabel(samplesData.class_labels, s.pred_class, lang);
      const subText = s.is_correct ? `${(s.confidence * 100).toFixed(0)}%` : `→ ${pLbl}`;
      const badgeHtml = isUnsure
        ? `<span class="sample-badge is-unsure">${t(lang, 'status_uncertain')}</span>`
        : '';

      return `
        <button type="button" class="sample-card ${sel ? 'is-selected' : ''} ${s.is_correct ? '' : 'is-wrong'}" data-sid="${s.image_id}" aria-pressed="${sel}">
          <img src="${s.orig_url}" alt="${s.image_id} ${tLbl}" loading="lazy" />
          <div class="sample-card-meta">
            <div class="sample-card-title"><span class="status-dot ${dotCls}" aria-hidden="true"></span><span>${tLbl}</span></div>
            <div class="sample-card-sub"><span class="tabular">${subText}</span>${badgeHtml}</div>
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

  function selectSampleById(id) {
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
  }

  return { render, selectSampleById };
}
