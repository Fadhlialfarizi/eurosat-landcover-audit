// Interactive 10x10 Confusion Matrix and cell inspector (A4 + A6)

import { confusionExplanation } from './glossary.js';
import { classLabel, t } from './i18n.js';

function escHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function createConfusionMatrixController({
  cmData,
  samplesData,
  onSelectSample,
  onPairChange,
  getLang,
}) {
  const switchEl = document.getElementById('cm-model-switch');
  const pairsEl = document.getElementById('cm-top-pairs');
  const gridEl = document.getElementById('cm-grid');
  const inspBodyEl = document.getElementById('cm-inspector-body');

  let activeModel = cmData.default_model || 'resnet18_calibrated';
  let selectedCell = null; // { tIdx, pIdx }
  let exampleIdx = 0;

  function pickDefaultCell() {
    const model = cmData.models[activeModel];
    if (model && model.top_pairs && model.top_pairs.length > 0) {
      selectedCell = { tIdx: model.top_pairs[0].true_idx, pIdx: model.top_pairs[0].pred_idx };
    } else {
      selectedCell = { tIdx: 0, pIdx: 0 };
    }
    exampleIdx = 0;
  }

  function notifyPairChange() {
    if (!selectedCell || typeof onPairChange !== 'function') return;
    const tName = cmData.classes[selectedCell.tIdx];
    const pName = cmData.classes[selectedCell.pIdx];
    if (tName && pName) onPairChange(tName, pName);
  }

  function renderInspector() {
    if (!inspBodyEl) return;
    const lang = getLang();
    if (!selectedCell) {
      inspBodyEl.innerHTML = `<p class="empty-state">${escHtml(t(lang, 'cm_pick_prompt'))}</p>`;
      return;
    }
    const { tIdx, pIdx } = selectedCell;
    const model = cmData.models[activeModel];
    const row = model.matrix[tIdx];
    const rowSum = Math.max(1, row.reduce((a, b) => a + b, 0));
    const count = row[pIdx];
    const pct = (count / rowSum) * 100;
    const tName = cmData.classes[tIdx];
    const pName = cmData.classes[pIdx];
    const tLbl = classLabel(cmData.class_labels, tName, lang);
    const pLbl = classLabel(cmData.class_labels, pName, lang);
    const isDiag = tIdx === pIdx;

    // Matching ResNet18 curated examples from samples.json (ALL exported examples)
    const matches = samplesData.samples.filter(
      (s) => s.true_idx === tIdx && s.pred_idx === pIdx,
    );
    if (matches.length === 0) exampleIdx = 0;
    else if (exampleIdx >= matches.length) exampleIdx = matches.length - 1;
    else if (exampleIdx < 0) exampleIdx = 0;

    const activeSample = matches[exampleIdx] || null;
    const whyText = confusionExplanation(tName, pName, lang);

    const thumbsHtml = matches.length > 0
      ? `
        <div style="margin-top:12px;">
          <div style="font-size:0.74rem;color:var(--ink-muted);margin-bottom:2px;">${escHtml(t(lang, 'cm_examples'))} (${matches.length})</div>
          <p class="cm-cap-legend">${escHtml(t(lang, 'cm_cap_legend'))}</p>
          <div class="cm-stepper">
            <button type="button" id="cm-step-prev" ${exampleIdx <= 0 ? 'disabled' : ''}>${escHtml(t(lang, 'cm_step_prev'))}</button>
            <span class="tabular">${escHtml(t(lang, 'cm_step_pos', { i: exampleIdx + 1, n: matches.length }))}</span>
            <button type="button" id="cm-step-next" ${exampleIdx >= matches.length - 1 ? 'disabled' : ''}>${escHtml(t(lang, 'cm_step_next'))}</button>
          </div>
          <div class="cm-active-preview">
            <img src="${escHtml(activeSample.orig_url)}" alt="${escHtml(t(lang, 'tile_alt', {
              true: classLabel(cmData.class_labels, activeSample.true_class, lang),
              pred: classLabel(cmData.class_labels, activeSample.pred_class, lang),
              conf: (activeSample.confidence * 100).toFixed(1),
            }))}" width="64" height="64" />
            <div class="cm-active-meta">
              <span class="meta-k">${escHtml(t(lang, 'cm_active_specimen'))}</span>
              <span class="mono" style="font-size:0.8rem;color:var(--ink);font-weight:500;">${escHtml(activeSample.image_id)}</span>
              <span class="mono tabular" style="font-size:0.75rem;color:var(--ink-muted);">${(activeSample.confidence * 100).toFixed(1)}%</span>
              <button type="button" class="toggle-btn" id="cm-inspect-active" style="align-self:flex-start;">${escHtml(t(lang, 'guess_inspect'))}</button>
            </div>
          </div>
          <div class="cm-inspector-thumbs">
            ${matches.map((s, idx) => {
              const sTrue = classLabel(cmData.class_labels, s.true_class, lang);
              const sPred = classLabel(cmData.class_labels, s.pred_class, lang);
              const conf = (s.confidence * 100).toFixed(0);
              const alt = t(lang, 'tile_alt', { true: sTrue, pred: sPred, conf: (s.confidence * 100).toFixed(1) });
              const isActive = idx === exampleIdx;
              return `
                <button type="button" class="mini-thumb-btn" data-step-idx="${idx}" data-open-sample="${escHtml(s.image_id)}" style="${isActive ? 'border-color:var(--ink);box-shadow:0 0 0 1px var(--ink);' : ''}" aria-pressed="${isActive}" aria-label="${escHtml(alt)}">
                  <img src="${escHtml(s.orig_url)}" alt="${escHtml(alt)}" loading="lazy" />
                  <span class="mini-thumb-cap">
                    <span>${escHtml(s.image_id.split('_').pop())}</span>
                    <span class="tabular">${conf}%</span>
                  </span>
                </button>`;
            }).join('')}
          </div>
        </div>`
      : `<p class="empty-state" style="margin-top:12px;">${escHtml(t(lang, 'cm_no_samples'))}</p>`;

    inspBodyEl.innerHTML = `
      <div class="inspector-meta-grid" style="border-top:none;padding-top:0;">
        <div>
          <span class="meta-k">${escHtml(t(lang, 'cm_true'))}</span>
          <span class="meta-v" style="display:inline-flex;align-items:center;gap:6px;color:var(--ink);"><span class="cls-dot" style="background:var(--cls-${tIdx});" aria-hidden="true"></span>${escHtml(tLbl)}</span>
        </div>
        <div>
          <span class="meta-k">${escHtml(t(lang, 'cm_pred'))}</span>
          <span class="meta-v" style="display:inline-flex;align-items:center;gap:6px;color:${isDiag ? 'var(--verify)' : 'var(--signal)'};"><span class="cls-dot" style="background:var(--cls-${pIdx});" aria-hidden="true"></span>${escHtml(pLbl)}</span>
        </div>
        <div>
          <span class="meta-k">${escHtml(t(lang, 'cm_count'))}</span>
          <span class="meta-v tabular">${count} / ${rowSum}</span>
        </div>
        <div>
          <span class="meta-k">${escHtml(t(lang, 'cm_row_pct'))}</span>
          <span class="meta-v tabular">${pct.toFixed(2)}%</span>
        </div>
      </div>
      <div style="font-size:0.78rem;color:var(--ink-faint);" class="mono">${escHtml(t(lang, 'cm_model_stats', {
        model: model.label,
        acc: `${(model.accuracy * 100).toFixed(2)}%`,
        f1: `${(model.macro_f1 * 100).toFixed(2)}%`,
      }))}</div>
      <p class="cm-why"><strong>${escHtml(t(lang, 'cm_why_label'))}</strong> ${escHtml(whyText)}</p>
      ${thumbsHtml}
    `;

    const prevBtn = document.getElementById('cm-step-prev');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (exampleIdx > 0) {
          exampleIdx -= 1;
          renderInspector();
        }
      });
    }
    const nextBtn = document.getElementById('cm-step-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (exampleIdx < matches.length - 1) {
          exampleIdx += 1;
          renderInspector();
        }
      });
    }
    const inspectActiveBtn = document.getElementById('cm-inspect-active');
    if (inspectActiveBtn && activeSample) {
      inspectActiveBtn.addEventListener('click', () => {
        onSelectSample(activeSample.image_id);
      });
    }

    inspBodyEl.querySelectorAll('[data-open-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        exampleIdx = Number(btn.dataset.stepIdx || 0);
        onSelectSample(btn.dataset.openSample);
      });
    });
  }

  function render() {
    if (!switchEl || !pairsEl || !gridEl) return;
    const lang = getLang();

    // Model switcher
    switchEl.innerHTML = Object.keys(cmData.models).map((key) => {
      const short = key === 'resnet18_calibrated' ? 'ResNet18'
        : key === 'lightgbm' ? 'LightGBM'
          : key === 'random_forest' ? t(lang, 'cm_model_rf')
            : t(lang, 'cm_model_logreg');
      const active = key === activeModel;
      return `<button type="button" class="seg-btn ${active ? 'is-active' : ''}" aria-pressed="${active}" data-cm-model="${escHtml(key)}">${escHtml(short)}</button>`;
    }).join('');

    switchEl.querySelectorAll('[data-cm-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeModel = btn.dataset.cmModel;
        pickDefaultCell();
        render();
        notifyPairChange();
      });
    });

    const model = cmData.models[activeModel];

    // Top confusion pairs chips
    pairsEl.innerHTML = model.top_pairs.slice(0, 6).map((pair) => {
      const active = selectedCell && selectedCell.tIdx === pair.true_idx && selectedCell.pIdx === pair.pred_idx;
      const tLbl = classLabel(cmData.class_labels, pair.true_class, lang);
      const pLbl = classLabel(cmData.class_labels, pair.pred_class, lang);
      return `<button type="button" class="chip-btn ${active ? 'is-active' : ''}" aria-pressed="${active}" data-t="${pair.true_idx}" data-p="${pair.pred_idx}"><span class="cls-dot" style="background:var(--cls-${pair.true_idx});" aria-hidden="true"></span><span>${escHtml(tLbl)}</span><span aria-hidden="true">→</span><span class="cls-dot" style="background:var(--cls-${pair.pred_idx});" aria-hidden="true"></span><span>${escHtml(pLbl)}</span><span class="mono" style="opacity:0.8;">(${pair.count})</span></button>`;
    }).join('');

    pairsEl.querySelectorAll('[data-t]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCell = { tIdx: Number(btn.dataset.t), pIdx: Number(btn.dataset.p) };
        exampleIdx = 0;
        render();
        notifyPairChange();
      });
    });

    // 10x10 Grid
    const maxDiag = Math.max(1, ...model.matrix.map((row, i) => row[i]));
    let maxErr = 1;
    model.matrix.forEach((row, ti) => row.forEach((v, pi) => {
      if (ti !== pi && v > maxErr) maxErr = v;
    }));

    const parts = [];
    parts.push(`<div class="cm-corner">${escHtml(t(lang, 'cm_corner'))}</div>`);
    cmData.classes.forEach((c, ci) => {
      const lbl = classLabel(cmData.class_labels, c, lang);
      parts.push(`<div class="cm-col-head" title="${escHtml(lbl)}"><span class="cm-col-head-label"><span class="cls-dot" style="background:var(--cls-${ci});width:7px;height:7px;border-radius:2px;" aria-hidden="true"></span><span>${escHtml(lbl)}</span></span></div>`);
    });

    model.matrix.forEach((row, ti) => {
      const rLbl = classLabel(cmData.class_labels, cmData.classes[ti], lang);
      // FULL class names, zero truncation
      parts.push(`<div class="cm-row-head" title="${escHtml(rLbl)}"><span>${escHtml(rLbl)}</span><span class="cls-dot" style="background:var(--cls-${ti});width:8px;height:8px;border-radius:2px;" aria-hidden="true"></span></div>`);
      row.forEach((val, pi) => {
        const isDiag = ti === pi;
        const isSel = selectedCell && selectedCell.tIdx === ti && selectedCell.pIdx === pi;
        const pLbl = classLabel(cmData.class_labels, cmData.classes[pi], lang);
        let bg = '';
        let color = '';
        if (val > 0) {
          if (isDiag) {
            const ratio = val / maxDiag;
            const alpha = (0.08 + 0.08 * ratio).toFixed(3);
            bg = `rgba(var(--cm-diag-base), ${alpha})`;
            color = 'var(--ink-muted)';
          } else {
            const ratio = Math.sqrt(val / maxErr);
            const alpha = (0.18 + 0.68 * ratio).toFixed(3);
            bg = `rgba(var(--cm-err-base), ${alpha})`;
            color = ratio > 0.48 ? '#FAF8F3' : 'var(--ink)';
          }
        }
        const styleParts = [];
        if (val > 0) styleParts.push(`background:${bg};color:${color};`);
        if (isSel) styleParts.push('outline:2px solid var(--ink);outline-offset:-2px;z-index:2;');
        const styleAttr = styleParts.length > 0 ? `style="${styleParts.join('')}"` : '';
        const classes = [
          'cm-cell',
          val === 0 ? 'is-zero' : '',
          isDiag ? 'is-diag' : (val > 0 ? 'is-error' : ''),
          isSel ? 'is-selected' : '',
        ].filter(Boolean).join(' ');
        const cellTxt = val === 0 ? '' : String(val);
        parts.push(
          `<button type="button" role="gridcell" tabindex="${isSel ? '0' : '-1'}" class="${classes}" data-r="${ti}" data-c="${pi}" ${styleAttr} aria-selected="${isSel}" aria-label="${escHtml(t(lang, 'cm_cell_aria', { trueLbl: rLbl, predLbl: pLbl, val }))}">${cellTxt}</button>`,
        );
      });
    });

    gridEl.innerHTML = parts.join('');
    const nClasses = cmData.classes.length;
    gridEl.querySelectorAll('.cm-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedCell = { tIdx: Number(cell.dataset.r), pIdx: Number(cell.dataset.c) };
        exampleIdx = 0;
        render();
        notifyPairChange();
      });
      cell.addEventListener('keydown', (ev) => {
        const r = Number(cell.dataset.r);
        const c = Number(cell.dataset.c);
        let nr = r;
        let nc = c;
        if (ev.key === 'ArrowRight') nc = Math.min(nClasses - 1, c + 1);
        else if (ev.key === 'ArrowLeft') nc = Math.max(0, c - 1);
        else if (ev.key === 'ArrowDown') nr = Math.min(nClasses - 1, r + 1);
        else if (ev.key === 'ArrowUp') nr = Math.max(0, r - 1);
        else if (ev.key === 'Home') nc = 0;
        else if (ev.key === 'End') nc = nClasses - 1;
        else return;

        ev.preventDefault();
        if (nr !== r || nc !== c) {
          selectedCell = { tIdx: nr, pIdx: nc };
          exampleIdx = 0;
          render();
          notifyPairChange();
          const nextEl = gridEl.querySelector(`.cm-cell[data-r="${nr}"][data-c="${nc}"]`);
          if (nextEl) nextEl.focus();
        }
      });
    });

    renderInspector();
  }

  function selectPair(trueClass, predClass) {
    const tIdx = cmData.classes.indexOf(trueClass);
    const pIdx = cmData.classes.indexOf(predClass);
    if (tIdx < 0 || pIdx < 0) return false;
    selectedCell = { tIdx, pIdx };
    exampleIdx = 0;
    render();
    return true;
  }

  function getSelectedPair() {
    if (!selectedCell) return null;
    return {
      trueClass: cmData.classes[selectedCell.tIdx],
      predClass: cmData.classes[selectedCell.pIdx],
    };
  }

  pickDefaultCell();
  return { render, selectPair, getSelectedPair };
}
