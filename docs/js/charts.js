// Crisp dependency-free SVG charts (Orbital Plate monochrome gray + focal signal tokens)

import { classLabel, t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

function drawMarker(svg, shape, cx, cy, size, fill, stroke, strokeWidth = 1.4) {
  if (shape === 'square') {
    const half = size / 2;
    return svg.appendChild(el('rect', {
      x: cx - half,
      y: cy - half,
      width: size,
      height: size,
      rx: 1,
      fill,
      stroke,
      'stroke-width': strokeWidth,
    }));
  }
  if (shape === 'diamond') {
    const r = size * 0.62;
    const pts = `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
    return svg.appendChild(el('polygon', {
      points: pts,
      fill,
      stroke,
      'stroke-width': strokeWidth,
    }));
  }
  return svg.appendChild(el('circle', {
    cx,
    cy,
    r: size / 2,
    fill,
    stroke,
    'stroke-width': strokeWidth,
  }));
}

export function renderPerClassChart(container, perClass, classLabels, lang = 'en') {
  if (!container) return;
  container.innerHTML = '';
  const w = 520;
  const rowH = 26;
  const padL = 138;
  const padR = 48;
  const padT = 10;
  const padB = 24;
  const h = padT + perClass.length * rowH + padB;
  const plotW = w - padL - padR;

  const svg = el('svg', {
    viewBox: `0 0 ${w} ${h}`,
    class: 'svg-chart',
    role: 'img',
    'aria-label': t(lang, 'aria_per_class_chart'),
  });

  const minVal = Math.min(...perClass.map((d) => Math.min(d.precision, d.recall, d.f1)));
  const xMin = minVal > 0.65 ? 0.6 : 0.0;
  const xOf = (v) => padL + ((Math.max(xMin, Math.min(1, v)) - xMin) / (1 - xMin)) * plotW;

  const ticks = xMin === 0.6 ? [0.6, 0.7, 0.8, 0.9, 1.0] : [0, 0.25, 0.5, 0.75, 1.0];
  for (const tk of ticks) {
    const x = xOf(tk);
    svg.appendChild(el('line', {
      x1: x, x2: x, y1: padT, y2: h - padB,
      stroke: tk === xMin ? 'var(--chart-axis)' : 'var(--chart-grid)',
      'stroke-width': 1,
    }));
    svg.appendChild(el('text', {
      x, y: h - 6,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, `${Math.round(tk * 100)}%`));
  }

  perClass.forEach((d, idx) => {
    const y0 = padT + idx * rowH;
    const cy = y0 + rowH / 2;
    const label = classLabel(classLabels, d.class_name, lang);
    const grp = el('g');
    grp.appendChild(el('title', {}, t(lang, 'per_class_tooltip', {
      cls: label,
      f1: `${(d.f1 * 100).toFixed(1)}%`,
      prec: `${(d.precision * 100).toFixed(1)}%`,
      rec: `${(d.recall * 100).toFixed(1)}%`,
      n: d.support ?? '—',
    })));

    grp.appendChild(el('text', {
      x: padL - 8, y: cy + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 10.5,
    }, label.length > 18 ? `${label.slice(0, 17)}…` : label));

    // F1 bar: emerald when >=98%, calm monochrome gray otherwise
    const xF1 = xOf(d.f1);
    grp.appendChild(el('rect', {
      x: padL, y: cy - 5,
      width: Math.max(2, xF1 - padL), height: 10,
      rx: 2,
      fill: d.f1 >= 0.98 ? 'var(--verify)' : 'var(--series-secondary)',
      opacity: d.f1 >= 0.98 ? '0.88' : '0.78',
    }));

    // Precision: solid charcoal dot
    grp.appendChild(el('circle', {
      cx: xOf(d.precision), cy,
      r: 3,
      fill: 'var(--series-primary)',
      stroke: 'var(--surface)',
      'stroke-width': 1,
    }));

    // Recall: open vermilion ring marker (distinct shape + color)
    grp.appendChild(el('circle', {
      cx: xOf(d.recall), cy,
      r: 3.3,
      fill: 'var(--surface)',
      stroke: 'var(--signal)',
      'stroke-width': 1.6,
    }));

    // F1 numeric label
    grp.appendChild(el('text', {
      x: w - 4, y: cy + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, `${(d.f1 * 100).toFixed(1)}%`));

    svg.appendChild(grp);
  });

  container.appendChild(svg);
}

export function renderReliabilityChart(container, calData, mode = 'both', lang = 'en') {
  if (!container) return;
  container.innerHTML = '';
  const w = 480;
  const h = 304;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 40;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xOf = (v) => padL + v * plotW;
  const yOf = (v) => padT + (1 - v) * plotH;

  const svg = el('svg', {
    viewBox: `0 0 ${w} ${h}`,
    class: 'svg-chart',
    role: 'img',
    'aria-label': t(lang, 'rel_aria'),
  });

  for (const tk of [0, 0.2, 0.4, 0.6, 0.8, 1.0]) {
    const x = xOf(tk);
    const y = yOf(tk);
    svg.appendChild(el('line', {
      x1: padL, x2: w - padR, y1: y, y2: y,
      stroke: tk === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
      'stroke-width': 1,
    }));
    svg.appendChild(el('line', {
      x1: x, x2: x, y1: padT, y2: h - padB,
      stroke: tk === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
      'stroke-width': 1,
    }));
    svg.appendChild(el('text', {
      x: padL - 7, y: y + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink-faint)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, tk.toFixed(1)));
    svg.appendChild(el('text', {
      x, y: h - padB + 15,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, tk.toFixed(1)));
  }

  svg.appendChild(el('text', {
    x: padL + plotW / 2, y: h - 6,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.5,
  }, t(lang, 'rel_x_axis')));
  svg.appendChild(el('text', {
    x: 13, y: padT + plotH / 2,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.5,
    transform: `rotate(-90 13 ${padT + plotH / 2})`,
  }, t(lang, 'rel_y_axis')));

  // Ideal diagonal (dotted neutral strong border)
  svg.appendChild(el('line', {
    x1: xOf(0), y1: yOf(0), x2: xOf(1), y2: yOf(1),
    stroke: 'var(--border-strong)',
    'stroke-width': 1.6,
    'stroke-dasharray': '2 4',
  }));
  svg.appendChild(el('text', {
    x: xOf(0.28), y: yOf(0.32),
    fill: 'var(--ink-faint)',
    'font-size': 9.2,
    'font-family': 'var(--font-mono)',
    transform: `rotate(-29 ${xOf(0.28)} ${yOf(0.32)})`,
  }, t(lang, 'rel_ideal')));

  // Subtle bin sample density backdrop for active series
  const refBins = mode === 'before' ? calData.test_before.reliability_bins : calData.test_after.reliability_bins;
  const maxFrac = Math.max(0.01, ...refBins.map((b) => b.fraction));
  for (const b of refBins) {
    if (b.count === 0) continue;
    const bh = (b.fraction / maxFrac) * (plotH * 0.22);
    const bx = xOf(b.bin_lower) + 1;
    const bw = Math.max(2, xOf(b.bin_upper) - xOf(b.bin_lower) - 2);
    svg.appendChild(el('rect', {
      x: bx, y: yOf(0) - bh, width: bw, height: bh,
      fill: 'var(--series-secondary)', opacity: '0.14',
    }));
  }

  function drawSeries(bins, color, { dashed = false, shape = 'circle' } = {}) {
    const pts = bins.filter((b) => b.count > 0 && b.avg_confidence !== null && b.avg_accuracy !== null);
    if (pts.length >= 2) {
      const dStr = pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xOf(b.avg_confidence)} ${yOf(b.avg_accuracy)}`).join(' ');
      const attrs = { d: dStr, fill: 'none', stroke: color, 'stroke-width': 2.2 };
      if (dashed) attrs['stroke-dasharray'] = '5 3';
      svg.appendChild(el('path', attrs));
    }
    for (const b of pts) {
      const cx = xOf(b.avg_confidence);
      const cy = yOf(b.avg_accuracy);
      svg.appendChild(el('line', {
        x1: cx, x2: cx, y1: cy, y2: yOf(b.avg_confidence),
        stroke: color, 'stroke-width': 1, opacity: '0.4',
      }));
      const sz = Math.max(5.2, Math.min(11, 4.4 + Math.sqrt(b.count) * 0.14));
      const marker = drawMarker(svg, shape, cx, cy, sz, color, 'var(--surface)', 1.3);
      marker.appendChild(el('title', {}, t(lang, 'rel_bin_tooltip', {
        lo: b.bin_lower.toFixed(2),
        hi: b.bin_upper.toFixed(2),
        n: b.count,
        conf: (b.avg_confidence * 100).toFixed(1),
        acc: (b.avg_accuracy * 100).toFixed(1),
      })));
    }
  }

  if (mode === 'both' || mode === 'before') {
    drawSeries(calData.test_before.reliability_bins, 'var(--signal)', { dashed: true, shape: 'square' });
  }
  if (mode === 'both' || mode === 'after') {
    drawSeries(calData.test_after.reliability_bins, 'var(--verify)', { dashed: false, shape: 'circle' });
  }

  container.appendChild(svg);
}

export function renderConformalCharts(sizeContainer, classContainer, alphaReport, classLabels, lang = 'en', titleSize = '', titleClass = '') {
  if (!sizeContainer || !classContainer) return;

  // 1. Set size distribution bars ("Unsure" vs "1 guess")
  sizeContainer.innerHTML = '';
  const histEntries = Object.entries(alphaReport.set_size_histogram);
  const total = alphaReport.n_samples || 1;
  const maxC = Math.max(1, ...histEntries.map(([, c]) => c));

  const w1 = 440;
  const h1 = 104;
  const svg1 = el('svg', { viewBox: `0 0 ${w1} ${h1}`, class: 'svg-chart', role: 'img', 'aria-label': titleSize });
  svg1.appendChild(el('text', {
    x: 2, y: 13,
    fill: 'var(--ink-muted)',
    'font-size': 10.5,
    'font-weight': 600,
  }, titleSize));

  svg1.appendChild(el('line', {
    x1: 4, x2: w1 - 4, y1: 76, y2: 76,
    stroke: 'var(--chart-axis)',
    'stroke-width': 1,
  }));

  const slotW = (w1 - 12) / histEntries.length;
  histEntries.forEach(([k, cnt], idx) => {
    const x = 6 + idx * slotW;
    const bw = slotW - 14;
    const bh = (cnt / maxC) * 46;
    const fill = k === '1' ? 'var(--verify)' : (k === '0' ? 'var(--signal)' : 'var(--series-primary)');
    const xLbl = k === '0'
      ? t(lang, 'conf_size_0')
      : k === '1'
        ? t(lang, 'conf_size_1')
        : t(lang, 'conf_size_multi', { k });

    const grp = el('g');
    grp.appendChild(el('title', {}, `${xLbl} (|C| = ${k}): ${cnt} (${((cnt / total) * 100).toFixed(1)}%)`));
    grp.appendChild(el('rect', {
      x, y: 76 - bh,
      width: bw, height: Math.max(2, bh),
      rx: 2, fill, opacity: cnt > 0 ? '0.88' : '0.28',
    }));
    grp.appendChild(el('text', {
      x: x + bw / 2, y: 70 - bh,
      'text-anchor': 'middle',
      fill: 'var(--ink)',
      'font-size': 9.4,
      'font-family': 'var(--font-mono)',
    }, `${cnt} (${((cnt / total) * 100).toFixed(1)}%)`));
    grp.appendChild(el('text', {
      x: x + bw / 2, y: 92,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 10,
    }, xLbl));
    svg1.appendChild(grp);
  });
  sizeContainer.appendChild(svg1);

  // 2. Class-conditional safety-net coverage vs target
  classContainer.innerHTML = '';
  const w2 = 440;
  const rowH = 19;
  const padL = 132;
  const padR = 46;
  const padT = 22;
  const padB = 20;
  const h2 = padT + alphaReport.per_class.length * rowH + padB;
  const plotW = w2 - padL - padR;
  const minCov = Math.min(alphaReport.target_coverage - 0.1, ...alphaReport.per_class.map((c) => c.empirical_coverage));
  const xMin = Math.max(0, Math.floor(minCov * 10) / 10);
  const xOf = (v) => padL + ((Math.max(xMin, Math.min(1, v)) - xMin) / (1 - xMin)) * plotW;

  const svg2 = el('svg', { viewBox: `0 0 ${w2} ${h2}`, class: 'svg-chart', role: 'img', 'aria-label': titleClass });
  svg2.appendChild(el('text', {
    x: 2, y: 12,
    fill: 'var(--ink-muted)',
    'font-size': 10.5,
    'font-weight': 600,
  }, titleClass));

  svg2.appendChild(el('line', {
    x1: padL, x2: padL, y1: padT - 2, y2: h2 - padB,
    stroke: 'var(--chart-axis)',
    'stroke-width': 1,
  }));

  const tx = xOf(alphaReport.target_coverage);
  svg2.appendChild(el('line', {
    x1: tx, x2: tx, y1: padT - 4, y2: h2 - padB,
    stroke: 'var(--ink)',
    'stroke-width': 1.4,
    'stroke-dasharray': '4 3',
  }));

  alphaReport.per_class.forEach((d, idx) => {
    const cy = padT + idx * rowH + rowH / 2;
    const lbl = classLabel(classLabels, d.class_name, lang);
    const ok = d.empirical_coverage >= alphaReport.target_coverage - 0.005;

    const grp = el('g');
    grp.appendChild(el('title', {}, t(lang, 'conf_bar_tooltip', {
      cls: lbl,
      cov: (d.empirical_coverage * 100).toFixed(1),
      n: d.count ?? '—',
    })));
    grp.appendChild(el('text', {
      x: padL - 6, y: cy + 3,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 9.8,
    }, lbl.length > 18 ? `${lbl.slice(0, 17)}…` : lbl));
    grp.appendChild(el('rect', {
      x: padL, y: cy - 4.5,
      width: Math.max(2, xOf(d.empirical_coverage) - padL), height: 9,
      rx: 2,
      fill: ok ? 'var(--verify)' : 'var(--signal)',
      opacity: '0.86',
    }));
    grp.appendChild(el('text', {
      x: w2 - 2, y: cy + 3,
      'text-anchor': 'end',
      fill: 'var(--ink)',
      'font-size': 9.4,
      'font-family': 'var(--font-mono)',
    }, `${(d.empirical_coverage * 100).toFixed(1)}%`));
    svg2.appendChild(grp);
  });

  svg2.appendChild(el('text', {
    x: tx, y: h2 - 5,
    'text-anchor': 'middle',
    fill: 'var(--ink)',
    'font-size': 9,
    'font-family': 'var(--font-mono)',
  }, t(lang, 'conf_target_label', { pct: (alphaReport.target_coverage * 100).toFixed(0) })));
  classContainer.appendChild(svg2);
}

export function renderStressChart(container, stressData, metricKey, lang = 'en') {
  if (!container) return;
  container.innerHTML = '';

  const seriesMeta = [
    { key: 'fog_haze', color: 'var(--series-primary)', dash: '', shape: 'circle', label: t(lang, 'corr_fog') },
    { key: 'brightness_drop', color: 'var(--series-secondary)', dash: '6 3', shape: 'square', label: t(lang, 'corr_bright') },
    { key: 'gaussian_noise', color: 'var(--signal)', dash: '', shape: 'diamond', label: t(lang, 'corr_noise') },
  ];

  const metricLabelMap = {
    accuracy: t(lang, 'sm_acc'),
    macro_f1: t(lang, 'sm_f1'),
    ece: t(lang, 'sm_ece'),
    conformal_05_coverage: t(lang, 'sm_cov'),
    conformal_05_avg_size: t(lang, 'sm_size'),
  };
  const metricLabel = metricLabelMap[metricKey] || metricKey;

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
  const h = 278;
  const padL = 54;
  const padR = 26;
  const padT = 18;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xOf = (sev) => padL + (sev / 4) * plotW;
  const yOf = (val) => padT + (1 - (val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const svg = el('svg', {
    viewBox: `0 0 ${w} ${h}`,
    class: 'svg-chart',
    role: 'img',
    'aria-label': t(lang, 'stress_aria', { metric: metricLabel }),
  });

  const nTicks = 5;
  for (let i = 0; i <= nTicks; i++) {
    const val = yMin + (i / nTicks) * (yMax - yMin);
    const y = yOf(val);
    svg.appendChild(el('line', {
      x1: padL, x2: w - padR, y1: y, y2: y,
      stroke: i === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
      'stroke-width': 1,
    }));
    const txt = isPct ? `${(val * 100).toFixed(0)}%` : val.toFixed(1);
    svg.appendChild(el('text', {
      x: padL - 8, y: y + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink-faint)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, txt));
  }

  for (let s = 0; s <= 4; s++) {
    const x = xOf(s);
    svg.appendChild(el('line', {
      x1: x, x2: x, y1: padT, y2: h - padB,
      stroke: s === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
      'stroke-width': 1,
    }));
    const lbl = s === 0 ? t(lang, 'sev_clean') : `S${s}`;
    svg.appendChild(el('text', {
      x, y: h - padB + 16,
      'text-anchor': 'middle',
      fill: 'var(--ink-muted)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, lbl));
  }

  if (metricKey === 'conformal_05_coverage') {
    const ty = yOf(0.95);
    svg.appendChild(el('line', {
      x1: padL, x2: w - padR, y1: ty, y2: ty,
      stroke: 'var(--verify)',
      'stroke-width': 1.3,
      'stroke-dasharray': '4 4',
    }));
    svg.appendChild(el('text', {
      x: w - padR - 4, y: ty - 4,
      'text-anchor': 'end',
      fill: 'var(--verify)',
      'font-size': 9.5,
      'font-family': 'var(--font-mono)',
    }, t(lang, 'stress_target_label')));
  }

  for (const s of seriesMeta) {
    const pts = stressData.corruptions[s.key];
    const dStr = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.severity)} ${yOf(p[metricKey])}`).join(' ');
    const pathAttrs = { d: dStr, fill: 'none', stroke: s.color, 'stroke-width': 2.4 };
    if (s.dash) pathAttrs['stroke-dasharray'] = s.dash;
    svg.appendChild(el('path', pathAttrs));

    for (const p of pts) {
      const cx = xOf(p.severity);
      const cy = yOf(p[metricKey]);
      const marker = drawMarker(svg, s.shape, cx, cy, 8, s.color, 'var(--surface)', 1.5);
      const valTxt = isPct ? `${(p[metricKey] * 100).toFixed(2)}%` : p[metricKey].toFixed(2);
      const sevLbl = p.severity === 0 ? t(lang, 'sev_clean') : `S${p.severity}`;
      const paramLbl = p.severity === 0 ? t(lang, 'stress_clean_param') : p.param_label;
      marker.appendChild(el('title', {}, t(lang, 'stress_pt_tooltip', {
        corr: s.label,
        sev: sevLbl,
        param: paramLbl,
        val: valTxt,
      })));
    }
  }

  container.appendChild(svg);
}
