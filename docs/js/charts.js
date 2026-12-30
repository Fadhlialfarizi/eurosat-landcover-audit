// Crisp dependency-free SVG charts (no external CDN libraries)

import { classLabel } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

export function renderPerClassChart(container, perClass, classLabels, lang) {
  container.innerHTML = '';
  const w = 520;
  const rowH = 26;
  const padL = 136;
  const padR = 46;
  const padT = 10;
  const padB = 22;
  const h = padT + perClass.length * rowH + padB;
  const plotW = w - padL - padR;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'svg-chart', role: 'img', 'aria-label': 'Per-class precision, recall, and F1 chart' });

  // Vertical gridlines (0.5..1.0 or 0..1.0)
  const minVal = Math.min(...perClass.map((d) => Math.min(d.precision, d.recall, d.f1)));
  const xMin = minVal > 0.65 ? 0.6 : 0.0;
  const xOf = (v) => padL + ((Math.max(xMin, Math.min(1, v)) - xMin) / (1 - xMin)) * plotW;

  const ticks = xMin === 0.6 ? [0.6, 0.7, 0.8, 0.9, 1.0] : [0, 0.25, 0.5, 0.75, 1.0];
  for (const tk of ticks) {
    const x = xOf(tk);
    svg.appendChild(el('line', { x1: x, x2: x, y1: padT, y2: h - padB, stroke: 'var(--chart-grid)', 'stroke-width': 1 }));
    svg.appendChild(el('text', { x, y: h - 6, 'text-anchor': 'middle', fill: 'var(--ink-faint)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, `${Math.round(tk * 100)}%`));
  }

  perClass.forEach((d, idx) => {
    const y0 = padT + idx * rowH;
    const cy = y0 + rowH / 2;
    const label = classLabel(classLabels, d.class_name, lang);
    svg.appendChild(el('text', { x: padL - 8, y: cy + 3.5, 'text-anchor': 'end', fill: 'var(--ink-muted)', 'font-size': 10.5 }, label.length > 18 ? `${label.slice(0, 17)}…` : label));

    // F1 bar
    const xF1 = xOf(d.f1);
    svg.appendChild(el('rect', { x: padL, y: cy - 5, width: Math.max(1, xF1 - padL), height: 10, rx: 2, fill: 'var(--accent)', opacity: '0.82' }));
    // Precision tick marker
    svg.appendChild(el('circle', { cx: xOf(d.precision), cy: cy - 2.2, r: 2.6, fill: 'var(--slate-blue)' }, null));
    // Recall tick marker
    svg.appendChild(el('circle', { cx: xOf(d.recall), cy: cy + 2.2, r: 2.6, fill: 'var(--amber)' }, null));
    // F1 value label
    svg.appendChild(el('text', { x: w - 4, y: cy + 3.5, 'text-anchor': 'end', fill: 'var(--ink)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, `${(d.f1 * 100).toFixed(1)}%`));
  });

  container.appendChild(svg);
}

export function renderReliabilityChart(container, calData, mode) {
  container.innerHTML = '';
  const w = 480;
  const h = 300;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xOf = (v) => padL + v * plotW;
  const yOf = (v) => padT + (1 - v) * plotH;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'svg-chart', role: 'img', 'aria-label': 'Reliability diagram before and after Temperature Scaling' });

  for (const tk of [0, 0.2, 0.4, 0.6, 0.8, 1.0]) {
    const x = xOf(tk);
    const y = yOf(tk);
    svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: y, y2: y, stroke: 'var(--chart-grid)', 'stroke-width': 1 }));
    svg.appendChild(el('line', { x1: x, x2: x, y1: padT, y2: h - padB, stroke: 'var(--chart-grid)', 'stroke-width': 1 }));
    svg.appendChild(el('text', { x: padL - 7, y: y + 3.5, 'text-anchor': 'end', fill: 'var(--ink-faint)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, tk.toFixed(1)));
    svg.appendChild(el('text', { x, y: h - padB + 15, 'text-anchor': 'middle', fill: 'var(--ink-faint)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, tk.toFixed(1)));
  }

  svg.appendChild(el('text', { x: padL + plotW / 2, y: h - 5, 'text-anchor': 'middle', fill: 'var(--ink-muted)', 'font-size': 10.5 }, 'Mean Predicted Confidence'));
  svg.appendChild(el('text', { x: 12, y: padT + plotH / 2, 'text-anchor': 'middle', fill: 'var(--ink-muted)', 'font-size': 10.5, transform: `rotate(-90 12 ${padT + plotH / 2})` }, 'Empirical Accuracy'));

  // Ideal diagonal
  svg.appendChild(el('line', {
    x1: xOf(0), y1: yOf(0), x2: xOf(1), y2: yOf(1),
    stroke: 'var(--ink-faint)', 'stroke-width': 1.5, 'stroke-dasharray': '4 4',
  }));

  // Draw bin sample density backdrop for active series
  const refBins = mode === 'before' ? calData.test_before.reliability_bins : calData.test_after.reliability_bins;
  const maxFrac = Math.max(0.01, ...refBins.map((b) => b.fraction));
  for (const b of refBins) {
    if (b.count === 0) continue;
    const bh = (b.fraction / maxFrac) * (plotH * 0.22);
    const bx = xOf(b.bin_lower) + 1;
    const bw = Math.max(2, xOf(b.bin_upper) - xOf(b.bin_lower) - 2);
    svg.appendChild(el('rect', {
      x: bx, y: yOf(0) - bh, width: bw, height: bh,
      fill: 'var(--slate-blue)', opacity: '0.18',
    }));
  }

  function drawSeries(bins, color, offset = 0) {
    const pts = bins.filter((b) => b.count > 0 && b.avg_confidence !== null && b.avg_accuracy !== null);
    if (pts.length >= 2) {
      const dStr = pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xOf(b.avg_confidence) + offset} ${yOf(b.avg_accuracy)}`).join(' ');
      svg.appendChild(el('path', { d: dStr, fill: 'none', stroke: color, 'stroke-width': 2.2 }));
    }
    for (const b of pts) {
      const cx = xOf(b.avg_confidence) + offset;
      const cy = yOf(b.avg_accuracy);
      // Gap whisker to ideal diagonal
      svg.appendChild(el('line', {
        x1: cx, x2: cx, y1: cy, y2: yOf(b.avg_confidence),
        stroke: color, 'stroke-width': 1, opacity: '0.45',
      }));
      const dot = el('circle', {
        cx, cy, r: Math.max(2.6, Math.min(6, 2.2 + Math.sqrt(b.count) * 0.08)),
        fill: color, stroke: 'var(--bg-elev)', 'stroke-width': 1.2,
      });
      dot.appendChild(el('title', {}, `Bin [${b.bin_lower.toFixed(2)}, ${b.bin_upper.toFixed(2)}] · n=${b.count} · conf=${(b.avg_confidence * 100).toFixed(1)}% · acc=${(b.avg_accuracy * 100).toFixed(1)}%`));
      svg.appendChild(dot);
    }
  }

  if (mode === 'both' || mode === 'before') {
    drawSeries(calData.test_before.reliability_bins, 'var(--coral)', 0);
  }
  if (mode === 'both' || mode === 'after') {
    drawSeries(calData.test_after.reliability_bins, 'var(--accent)', 0);
  }

  container.appendChild(svg);
}

export function renderConformalCharts(sizeContainer, classContainer, alphaReport, classLabels, lang, titleSize, titleClass) {
  // 1. Set size distribution bars
  sizeContainer.innerHTML = '';
  const histEntries = Object.entries(alphaReport.set_size_histogram);
  const total = alphaReport.n_samples || 1;
  const maxC = Math.max(1, ...histEntries.map(([, c]) => c));

  const w1 = 440;
  const h1 = 96;
  const svg1 = el('svg', { viewBox: `0 0 ${w1} ${h1}`, class: 'svg-chart', role: 'img', 'aria-label': titleSize });
  svg1.appendChild(el('text', { x: 2, y: 12, fill: 'var(--ink-muted)', 'font-size': 10.5, 'font-weight': 600 }, titleSize));

  const slotW = (w1 - 12) / histEntries.length;
  histEntries.forEach(([k, cnt], idx) => {
    const x = 6 + idx * slotW;
    const bw = slotW - 14;
    const bh = (cnt / maxC) * 48;
    const fill = k === '1' ? 'var(--accent)' : (k === '0' ? 'var(--coral)' : 'var(--amber)');
    svg1.appendChild(el('rect', { x, y: 72 - bh, width: bw, height: Math.max(2, bh), rx: 2, fill, opacity: '0.88' }));
    svg1.appendChild(el('text', { x: x + bw / 2, y: 66 - bh, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': 9.5, 'font-family': 'var(--font-mono)' }, `${cnt} (${((cnt / total) * 100).toFixed(1)}%)`));
    svg1.appendChild(el('text', { x: x + bw / 2, y: 88, 'text-anchor': 'middle', fill: 'var(--ink-faint)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, `|C| = ${k}`));
  });
  sizeContainer.appendChild(svg1);

  // 2. Class-conditional coverage vs target
  classContainer.innerHTML = '';
  const w2 = 440;
  const rowH = 19;
  const padL = 128;
  const padR = 46;
  const padT = 22;
  const padB = 18;
  const h2 = padT + alphaReport.per_class.length * rowH + padB;
  const plotW = w2 - padL - padR;
  const minCov = Math.min(alphaReport.target_coverage - 0.1, ...alphaReport.per_class.map((c) => c.empirical_coverage));
  const xMin = Math.max(0, Math.floor(minCov * 10) / 10);
  const xOf = (v) => padL + ((Math.max(xMin, Math.min(1, v)) - xMin) / (1 - xMin)) * plotW;

  const svg2 = el('svg', { viewBox: `0 0 ${w2} ${h2}`, class: 'svg-chart', role: 'img', 'aria-label': titleClass });
  svg2.appendChild(el('text', { x: 2, y: 12, fill: 'var(--ink-muted)', 'font-size': 10.5, 'font-weight': 600 }, titleClass));

  // Target coverage dashed line
  const tx = xOf(alphaReport.target_coverage);
  svg2.appendChild(el('line', { x1: tx, x2: tx, y1: padT - 4, y2: h2 - padB, stroke: 'var(--amber)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }));

  alphaReport.per_class.forEach((d, idx) => {
    const cy = padT + idx * rowH + rowH / 2;
    const lbl = classLabel(classLabels, d.class_name, lang);
    svg2.appendChild(el('text', { x: padL - 6, y: cy + 3, 'text-anchor': 'end', fill: 'var(--ink-muted)', 'font-size': 9.8 }, lbl.length > 18 ? `${lbl.slice(0, 17)}…` : lbl));
    const ok = d.empirical_coverage >= alphaReport.target_coverage - 0.005;
    svg2.appendChild(el('rect', {
      x: padL, y: cy - 4.5,
      width: Math.max(2, xOf(d.empirical_coverage) - padL), height: 9,
      rx: 2, fill: ok ? 'var(--accent)' : 'var(--coral)', opacity: '0.84',
    }));
    svg2.appendChild(el('text', { x: w2 - 2, y: cy + 3, 'text-anchor': 'end', fill: 'var(--ink)', 'font-size': 9.4, 'font-family': 'var(--font-mono)' }, `${(d.empirical_coverage * 100).toFixed(1)}%`));
  });

  svg2.appendChild(el('text', { x: tx, y: h2 - 4, 'text-anchor': 'middle', fill: 'var(--amber)', 'font-size': 9, 'font-family': 'var(--font-mono)' }, `target ${(alphaReport.target_coverage * 100).toFixed(0)}%`));
  classContainer.appendChild(svg2);
}

export function renderStressChart(container, stressData, metricKey) {
  container.innerHTML = '';
  const seriesMeta = [
    { key: 'fog_haze', color: 'var(--slate-blue)', label: 'Fog / Haze' },
    { key: 'brightness_drop', color: 'var(--amber)', label: 'Brightness Drop' },
    { key: 'gaussian_noise', color: 'var(--coral)', label: 'Gaussian Noise' },
  ];
  const isPct = metricKey === 'accuracy' || metricKey === 'macro_f1' || metricKey === 'conformal_05_coverage' || metricKey === 'ece';
  const allVals = seriesMeta.flatMap((s) => stressData.corruptions[s.key].map((p) => p[metricKey]));
  let yMin = 0;
  let yMax = Math.max(...allVals, isPct ? 1.0 : 2.0);
  if (metricKey === 'ece') {
    yMin = 0;
    yMax = Math.min(1.0, Math.max(0.25, Math.ceil(Math.max(...allVals) * 10) / 10));
  } else if (metricKey === 'conformal_05_avg_size') {
    yMin = 0;
    yMax = Math.min(10.0, Math.max(2.0, Math.ceil(Math.max(...allVals))));
  }

  const w = 780;
  const h = 280;
  const padL = 52;
  const padR = 24;
  const padT = 18;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xOf = (sev) => padL + (sev / 4) * plotW;
  const yOf = (val) => padT + (1 - (val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'svg-chart', role: 'img', 'aria-label': `Stress test chart for ${metricKey}` });

  const nTicks = 5;
  for (let i = 0; i <= nTicks; i++) {
    const val = yMin + (i / nTicks) * (yMax - yMin);
    const y = yOf(val);
    svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: y, y2: y, stroke: 'var(--chart-grid)', 'stroke-width': 1 }));
    const txt = isPct ? `${(val * 100).toFixed(0)}%` : val.toFixed(1);
    svg.appendChild(el('text', { x: padL - 8, y: y + 3.5, 'text-anchor': 'end', fill: 'var(--ink-faint)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, txt));
  }

  for (let s = 0; s <= 4; s++) {
    const x = xOf(s);
    svg.appendChild(el('line', { x1: x, x2: x, y1: padT, y2: h - padB, stroke: 'var(--chart-grid)', 'stroke-width': 1 }));
    svg.appendChild(el('text', { x, y: h - padB + 16, 'text-anchor': 'middle', fill: 'var(--ink-muted)', 'font-size': 10, 'font-family': 'var(--font-mono)' }, s === 0 ? 'S0 (Clean)' : `S${s}`));
  }

  if (metricKey === 'conformal_05_coverage') {
    const ty = yOf(0.95);
    svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: ty, y2: ty, stroke: 'var(--accent)', 'stroke-width': 1.2, 'stroke-dasharray': '4 4' }));
    svg.appendChild(el('text', { x: w - padR - 4, y: ty - 4, 'text-anchor': 'end', fill: 'var(--accent)', 'font-size': 9.5, 'font-family': 'var(--font-mono)' }, '95% target'));
  }

  for (const s of seriesMeta) {
    const pts = stressData.corruptions[s.key];
    const dStr = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.severity)} ${yOf(p[metricKey])}`).join(' ');
    svg.appendChild(el('path', { d: dStr, fill: 'none', stroke: s.color, 'stroke-width': 2.4 }));
    for (const p of pts) {
      const cx = xOf(p.severity);
      const cy = yOf(p[metricKey]);
      const dot = el('circle', { cx, cy, r: 4, fill: s.color, stroke: 'var(--bg-elev)', 'stroke-width': 1.4 });
      const valTxt = isPct ? `${(p[metricKey] * 100).toFixed(2)}%` : p[metricKey].toFixed(2);
      dot.appendChild(el('title', {}, `${s.label} S${p.severity} (${p.param_label}): ${valTxt}`));
      svg.appendChild(dot);
    }
  }

  container.appendChild(svg);
}
