// Interactive 10x10 Confusion Matrix and cell inspector

import { classLabel, t } from './i18n.js';

export function createConfusionMatrixController({
  cmData,
  samplesData,
  onSelectSample,
  getLang,
}) {
  const switchEl = document.getElementById('cm-model-switch');
  const pairsEl = document.getElementById('cm-top-pairs');
  const gridEl = document.getElementById('cm-grid');
  const inspBodyEl = document.getElementById('cm-inspector-body');

  let activeModel = cmData.default_model || 'resnet18_calibrated';
  let selectedCell = null; // { tIdx, pIdx }

  function pickDefaultCell() {
    const model = cmData.models[activeModel];
    if (model && model.top_pairs && model.top_pairs.length > 0) {
      selectedCell = { tIdx: model.top_pairs[0].true_idx, pIdx: model.top_pairs[0].pred_idx };
    } else {
      selectedCell = { tIdx: 0, pIdx: 0 };
    }
  }

  function renderInspector() {
    if (!inspBodyEl) return;
    const lang = getLang();
    if (!selectedCell) {
      inspBodyEl.innerHTML = `<p class="empty-state">${t(lang, 'cm_pick_prompt')}</p>`;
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
    const isDiag = tIdx === pIdx;

    // Matching ResNet18 curated examples from samples.json
    const matches = samplesData.samples.filter(
      (s) => s.true_idx === tIdx && s.pred_idx === pIdx,
    );

    const thumbsHtml = matches.length > 0
      ? `
        <div style="margin-top:12px;">
          <div style="font-size:0.74rem;color:var(--ink-muted);margin-bottom:4px;">${t(lang, 'cm_examples')} (${matches.length})</div>
          <div class="cm-inspector-thumbs">
            ${matches.slice(0, 6).map((s) => `
              <button type="button" class="mini-thumb-btn" data-open-sample="${s.image_id}" aria-label="${t(lang, 'hero_tile_aria', { cls: classLabel(cmData.class_labels, s.true_class, lang), conf: (s.confidence * 100).toFixed(0) })}">
                <img src="${s.orig_url}" alt="${s.image_id}" loading="lazy" />
                <span class="mini-thumb-cap">
                  <span>${s.image_id.split('_').pop()}</span>
                  <span class="tabular">${(s.confidence * 100).toFixed(0)}%</span>
                </span>
              </button>
            `).join('')}
          </div>
        </div>`
      : `<p class="empty-state" style="margin-top:12px;">${t(lang, 'cm_no_samples')}</p>`;

    inspBodyEl.innerHTML = `
      <div class="inspector-meta-grid" style="border-top:none;padding-top:0;">
        <div>
          <span class="meta-k">${t(lang, 'cm_true')}</span>
          <span class="meta-v" style="color:var(--verify);">${classLabel(cmData.class_labels, tName, lang)}</span>
        </div>
        <div>
          <span class="meta-k">${t(lang, 'cm_pred')}</span>
          <span class="meta-v" style="color:${isDiag ? 'var(--verify)' : 'var(--signal)'};">${classLabel(cmData.class_labels, pName, lang)}</span>
        </div>
        <div>
          <span class="meta-k">${t(lang, 'cm_count')}</span>
          <span class="meta-v tabular">${count} / ${rowSum}</span>
        </div>
        <div>
          <span class="meta-k">${t(lang, 'cm_row_pct')}</span>
          <span class="meta-v tabular">${pct.toFixed(2)}%</span>
        </div>
      </div>
      <div style="font-size:0.78rem;color:var(--ink-faint);" class="mono">${t(lang, 'cm_model_stats', {
        model: model.label,
        acc: `${(model.accuracy * 100).toFixed(2)}%`,
        f1: `${(model.macro_f1 * 100).toFixed(2)}%`,
      })}</div>
      ${thumbsHtml}
    `;

    inspBodyEl.querySelectorAll('[data-open-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        onSelectSample(btn.dataset.openSample);
        const galleryEl = document.getElementById('gallery');
        if (galleryEl) galleryEl.scrollIntoView({ behavior: 'smooth' });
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
      return `<button type="button" class="seg-btn ${active ? 'is-active' : ''}" aria-pressed="${active}" data-cm-model="${key}">${short}</button>`;
    }).join('');

    switchEl.querySelectorAll('[data-cm-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeModel = btn.dataset.cmModel;
        pickDefaultCell();
        render();
      });
    });

    const model = cmData.models[activeModel];

    // Top confusion pairs chips
    pairsEl.innerHTML = model.top_pairs.slice(0, 6).map((pair) => {
      const active = selectedCell && selectedCell.tIdx === pair.true_idx && selectedCell.pIdx === pair.pred_idx;
      const tLbl = classLabel(cmData.class_labels, pair.true_class, lang);
      const pLbl = classLabel(cmData.class_labels, pair.pred_class, lang);
      return `<button type="button" class="chip-btn ${active ? 'is-active' : ''}" aria-pressed="${active}" data-t="${pair.true_idx}" data-p="${pair.pred_idx}">${tLbl} → ${pLbl} (${pair.count})</button>`;
    }).join('');

    pairsEl.querySelectorAll('[data-t]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCell = { tIdx: Number(btn.dataset.t), pIdx: Number(btn.dataset.p) };
        render();
      });
    });

    // 10x10 Grid
    const maxDiag = Math.max(1, ...model.matrix.map((row, i) => row[i]));
    let maxErr = 1;
    model.matrix.forEach((row, ti) => row.forEach((v, pi) => {
      if (ti !== pi && v > maxErr) maxErr = v;
    }));

    const parts = [];
    parts.push(`<div class="cm-corner">${t(lang, 'cm_corner')}</div>`);
    cmData.classes.forEach((c) => {
      const lbl = classLabel(cmData.class_labels, c, lang);
      parts.push(`<div class="cm-col-head" title="${lbl}">${lbl}</div>`);
    });

    model.matrix.forEach((row, ti) => {
      const rLbl = classLabel(cmData.class_labels, cmData.classes[ti], lang);
      parts.push(`<div class="cm-row-head" title="${rLbl}">${rLbl.length > 14 ? `${rLbl.slice(0, 13)}…` : rLbl}</div>`);
      row.forEach((val, pi) => {
        const isDiag = ti === pi;
        const isSel = selectedCell && selectedCell.tIdx === ti && selectedCell.pIdx === pi;
        const pLbl = classLabel(cmData.class_labels, cmData.classes[pi], lang);
        let bg = '';
        let color = '';
        if (val > 0) {
          if (isDiag) {
            const ratio = val / maxDiag;
            const alpha = (0.16 + 0.72 * ratio).toFixed(3);
            bg = `rgba(var(--cm-diag-base), ${alpha})`;
            color = ratio > 0.50 ? '#ffffff' : 'var(--ink)';
          } else {
            const ratio = Math.sqrt(val / maxErr);
            const alpha = (0.18 + 0.72 * ratio).toFixed(3);
            bg = `rgba(var(--cm-err-base), ${alpha})`;
            color = ratio > 0.52 ? '#ffffff' : 'var(--ink)';
          }
        }
        const styleAttr = val > 0 ? `style="background:${bg};color:${color};"` : '';
        parts.push(
          `<button type="button" role="gridcell" class="cm-cell ${val === 0 ? 'is-zero' : ''} ${isSel ? 'is-selected' : ''}" data-r="${ti}" data-c="${pi}" ${styleAttr} aria-label="${t(lang, 'cm_cell_aria', { trueLbl: rLbl, predLbl: pLbl, val })}">${val}</button>`,
        );
      });
    });

    gridEl.innerHTML = parts.join('');
    gridEl.querySelectorAll('.cm-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedCell = { tIdx: Number(cell.dataset.r), pIdx: Number(cell.dataset.c) };
        render();
      });
    });

    renderInspector();
  }

  pickDefaultCell();
  return { render };
}
