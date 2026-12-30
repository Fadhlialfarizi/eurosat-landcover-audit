// Crisp dependency-free SVG charts (Orbital Plate monochrome gray + focal signal tokens)

import { wilsonCI } from './glossary.js';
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

function fmtInt(n, lang) {
  return Number(n).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
}

function fmtDec(v, digits, lang) {
  const s = Number(v).toFixed(digits);
  return lang === 'id' ? s.replace('.', ',') : s;
}

function appendChartHeader(svg, width, title, subtitle) {
  if (title) {
    svg.appendChild(el('text', {
      x: 2,
      y: 14,
      fill: 'var(--ink)',
      'font-size': 11.4,
      'font-weight': 700,
    }, title));
  }
  if (subtitle) {
    svg.appendChild(el('text', {
      x: 2,
      y: 28,
      fill: 'var(--ink-faint)',
      'font-size': 9.6,
      'font-family': 'var(--font-mono)',
    }, subtitle));
  }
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

  const totalN = perClass.reduce((acc, d) => acc + (d.support || 0), 0);
  const sortedByF1 = perClass.slice().sort((a, b) => a.f1 - b.f1);
  const worst = sortedByF1[0];
  const best = sortedByF1[sortedByF1.length - 1];
  const worstLbl = worst ? classLabel(classLabels, worst.class_name, lang) : '';
  const bestLbl = best ? classLabel(classLabels, best.class_name, lang) : '';
  const findingTitle = worst && best
    ? (lang === 'id'
      ? `Tersulit: ${worstLbl} (${fmtDec(worst.f1 * 100, 1, lang)}%); Terbaik: ${bestLbl} (${fmtDec(best.f1 * 100, 1, lang)}%)`
      : `Hardest: ${worstLbl} (${fmtDec(worst.f1 * 100, 1, lang)}%); Best: ${bestLbl} (${fmtDec(best.f1 * 100, 1, lang)}%)`)
    : t(lang, 'per_class_finding');
  const scopeSub = lang === 'id'
    ? `n = ${fmtInt(totalN, lang)} foto uji Eropa baru · skor % · garis = CI Wilson 95%`
    : `n = ${fmtInt(totalN, lang)} unseen European test photos · % score · whiskers = 95% Wilson CI`;

  const w = 560;
  const rowH = 26;
  const padL = 186;
  const padR = 50;
  const padT = 40;
  const padB = 38;
  const h = padT + perClass.length * rowH + padB;
  const plotW = w - padL - padR;

  const svg = el('svg', {
    viewBox: `0 0 ${w} ${h}`,
    class: 'svg-chart',
    role: 'img',
    'aria-label': t(lang, 'aria_per_class_chart'),
  });

  appendChartHeader(svg, w, findingTitle, scopeSub);

  const minVal = Math.min(...perClass.map((d) => {
    const k = Math.round((d.recall ?? 0) * (d.support || 0));
    const ci = wilsonCI(k, d.support || 0);
    return Math.min(d.precision, d.recall, d.f1, ci.low);
  }));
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
      x, y: h - padB + 14,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, `${Math.round(tk * 100)}%`));
  }

  svg.appendChild(el('text', {
    x: padL + plotW / 2, y: h - 8,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.2,
  }, t(lang, 'per_class_x_axis')));

  const lowErrorClasses = [];

  perClass.forEach((d, idx) => {
    const y0 = padT + idx * rowH;
    const cy = y0 + rowH / 2;
    const label = classLabel(classLabels, d.class_name, lang);
    const support = d.support || 0;
    const tp = Math.round(d.recall * support);
    const errCount = Math.max(0, support - tp);
    const ci = wilsonCI(tp, support);
    const isLowErr = errCount > 0 && errCount < 10;
    if (isLowErr) lowErrorClasses.push(`${label} (k=${errCount})`);

    const tooltipParts = [
      t(lang, 'per_class_tooltip', {
        cls: label,
        f1: `${(d.f1 * 100).toFixed(1)}%`,
        prec: `${(d.precision * 100).toFixed(1)}%`,
        rec: `${(d.recall * 100).toFixed(1)}%`,
        n: support,
      }),
      t(lang, 'per_class_ci_tooltip', {
        lo: (ci.low * 100).toFixed(1),
        hi: (ci.high * 100).toFixed(1),
      }),
    ];
    if (isLowErr) tooltipParts.push(t(lang, 'per_class_low_n_flag', { k: errCount }));

    const grp = el('g');
    grp.appendChild(el('title', {}, tooltipParts.join(' · ')));

    const rowLabelText = `${label} (n=${support})${isLowErr ? ' †' : ''}`;
    grp.appendChild(el('text', {
      x: padL - 8, y: cy + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 10,
    }, rowLabelText));

    // F1 bar: emerald when >=98%, calm monochrome gray otherwise
    const xF1 = xOf(d.f1);
    grp.appendChild(el('rect', {
      x: padL, y: cy - 5,
      width: Math.max(2, xF1 - padL), height: 10,
      rx: 2,
      fill: d.f1 >= 0.98 ? 'var(--verify)' : 'var(--series-secondary)',
      opacity: d.f1 >= 0.98 ? '0.88' : '0.78',
    }));

    // Wilson 95% CI whiskers around recall
    const xCiLo = xOf(ci.low);
    const xCiHi = xOf(ci.high);
    grp.appendChild(el('line', {
      x1: xCiLo, x2: xCiHi, y1: cy, y2: cy,
      stroke: 'var(--signal)',
      'stroke-width': 1.35,
      opacity: '0.78',
    }));
    grp.appendChild(el('line', {
      x1: xCiLo, x2: xCiLo, y1: cy - 3.5, y2: cy + 3.5,
      stroke: 'var(--signal)',
      'stroke-width': 1.2,
      opacity: '0.78',
    }));
    grp.appendChild(el('line', {
      x1: xCiHi, x2: xCiHi, y1: cy - 3.5, y2: cy + 3.5,
      stroke: 'var(--signal)',
      'stroke-width': 1.2,
      opacity: '0.78',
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

  const ciNoteEl = document.getElementById('per-class-ci-note');
  if (ciNoteEl) {
    const suffix = lowErrorClasses.length > 0
      ? ` († ${lowErrorClasses.join(', ')})`
      : '';
    ciNoteEl.textContent = `${t(lang, 'small_n_note')}${suffix}`;
  }
}

export function renderReliabilityChart(container, calData, mode = 'both', lang = 'en') {
  if (!container) return;
  container.innerHTML = '';

  const totalN = calData.test_after.reliability_bins.reduce((s, b) => s + (b.count || 0), 0);
  const topBin = calData.test_after.reliability_bins.find((b) => b.bin_upper === 1 || b.bin_upper >= 0.999);
  const topShare = topBin && totalN > 0 ? ((topBin.count / totalN) * 100).toFixed(1) : null;
  const findingTitle = topShare
    ? (lang === 'id'
      ? `${fmtDec(topShare, 1, lang)}% foto berada di rentang yakin teratas—sesuai kenyataan`
      : `${topShare}% of photos sit in the top confidence bin—matching reality`)
    : t(lang, 'rel_finding');
  const scopeSub = lang === 'id'
    ? `n = ${fmtInt(totalN, lang)} foto uji Eropa baru · ${calData.test_after.reliability_bins.length} rentang`
    : `n = ${fmtInt(totalN, lang)} unseen European test photos · ${calData.test_after.reliability_bins.length} bins`;

  const w = 480;
  const h = 332;
  const padL = 52;
  const padR = 18;
  const padT = 42;
  const padB = 42;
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

  appendChartHeader(svg, w, findingTitle, scopeSub);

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
    }, `${Math.round(tk * 100)}%`));
    svg.appendChild(el('text', {
      x, y: h - padB + 15,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, `${Math.round(tk * 100)}%`));
  }

  svg.appendChild(el('text', {
    x: padL + plotW / 2, y: h - 7,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.2,
  }, t(lang, 'rel_x_axis')));
  svg.appendChild(el('text', {
    x: 13, y: padT + plotH / 2,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.2,
    transform: `rotate(-90 13 ${padT + plotH / 2})`,
  }, t(lang, 'rel_y_axis')));

  // Ideal diagonal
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

  // Density backdrop for active series
  const refBins = mode === 'before' ? calData.test_before.reliability_bins : calData.test_after.reliability_bins;
  const maxFrac = Math.max(0.01, ...refBins.map((b) => b.fraction));
  const densityGrp = el('g', { class: 'rel-anim' });
  for (const b of refBins) {
    if (b.count === 0) continue;
    const bh = (b.fraction / maxFrac) * (plotH * 0.22);
    const bx = xOf(b.bin_lower) + 1;
    const bw = Math.max(2, xOf(b.bin_upper) - xOf(b.bin_lower) - 2);
    densityGrp.appendChild(el('rect', {
      x: bx, y: yOf(0) - bh, width: bw, height: bh,
      fill: 'var(--series-secondary)', opacity: '0.14',
      class: 'rel-anim',
    }));
  }
  svg.appendChild(densityGrp);

  function drawSeries(bins, color, { dashed = false, shape = 'circle', visible = true } = {}) {
    const g = el('g', {
      class: 'rel-anim',
      opacity: visible ? '1' : '0',
      'pointer-events': visible ? 'auto' : 'none',
    });
    const pts = bins.filter((b) => b.count > 0 && b.avg_confidence !== null && b.avg_accuracy !== null);
    if (pts.length >= 2) {
      const dStr = pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xOf(b.avg_confidence)} ${yOf(b.avg_accuracy)}`).join(' ');
      const attrs = { d: dStr, fill: 'none', stroke: color, 'stroke-width': 2.2, class: 'rel-anim' };
      if (dashed) attrs['stroke-dasharray'] = '5 3';
      g.appendChild(el('path', attrs));
    }
    for (const b of pts) {
      const cx = xOf(b.avg_confidence);
      const cy = yOf(b.avg_accuracy);
      g.appendChild(el('line', {
        x1: cx, x2: cx, y1: cy, y2: yOf(b.avg_confidence),
        stroke: color, 'stroke-width': 1, opacity: '0.4', class: 'rel-anim',
      }));
      const sz = Math.max(5.2, Math.min(11, 4.4 + Math.sqrt(b.count) * 0.14));
      const marker = drawMarker(g, shape, cx, cy, sz, color, 'var(--surface)', 1.3);
      marker.setAttribute('class', 'rel-anim');
      marker.appendChild(el('title', {}, t(lang, 'rel_bin_tooltip', {
        lo: b.bin_lower.toFixed(2),
        hi: b.bin_upper.toFixed(2),
        n: b.count,
        conf: (b.avg_confidence * 100).toFixed(1),
        acc: (b.avg_accuracy * 100).toFixed(1),
      })));
    }
    svg.appendChild(g);
  }

  drawSeries(calData.test_before.reliability_bins, 'var(--signal)', {
    dashed: true,
    shape: 'square',
    visible: mode === 'both' || mode === 'before',
  });
  drawSeries(calData.test_after.reliability_bins, 'var(--verify)', {
    dashed: false,
    shape: 'circle',
    visible: mode === 'both' || mode === 'after',
  });

  // Annotate the largest-gap bin for the active series
  const activeBins = mode === 'before' ? calData.test_before.reliability_bins : calData.test_after.reliability_bins;
  const nonEmpty = activeBins.filter((b) => b.count > 0 && b.avg_confidence !== null && b.avg_accuracy !== null);
  if (nonEmpty.length > 0) {
    const worstBin = nonEmpty.reduce((best, b) => {
      const gapB = Math.abs(b.gap ?? (b.avg_confidence - b.avg_accuracy));
      const gapBest = Math.abs(best.gap ?? (best.avg_confidence - best.avg_accuracy));
      return gapB > gapBest ? b : best;
    }, nonEmpty[0]);
    const gapPct = (Math.abs(worstBin.gap ?? (worstBin.avg_confidence - worstBin.avg_accuracy)) * 100).toFixed(1);
    const px = xOf(worstBin.avg_confidence);
    const py = yOf(worstBin.avg_accuracy);
    const annColor = mode === 'before' ? 'var(--signal)' : 'var(--ink)';
    const labelTxt = lang === 'id'
      ? `Selisih terbesar: ${fmtDec(gapPct, 1, lang)} pp (n=${worstBin.count})`
      : `Largest gap: ${gapPct} pp (n=${worstBin.count})`;
    const lx = Math.max(padL + 10, Math.min(w - padR - 172, px - 140));
    const ly = Math.max(padT + 18, Math.min(h - padB - 18, py + 34));
    const annGrp = el('g', { class: 'rel-anim' });
    annGrp.appendChild(el('line', {
      x1: px, y1: py, x2: lx + 82, y2: ly - 10,
      stroke: annColor, 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: '0.65',
    }));
    annGrp.appendChild(el('rect', {
      x: lx - 4, y: ly - 11, width: 168, height: 16, rx: 3,
      fill: 'var(--surface)', stroke: 'var(--border-strong)', 'stroke-width': 0.9, opacity: '0.94',
    }));
    annGrp.appendChild(el('text', {
      x: lx + 2, y: ly + 0.5,
      fill: annColor,
      'font-size': 8.7,
      'font-family': 'var(--font-mono)',
      'font-weight': 600,
    }, labelTxt));
    svg.appendChild(annGrp);
  }

  container.appendChild(svg);
}

export function renderConformalCharts(sizeContainer, classContainer, alphaReport, classLabels, lang = 'en', titleSize = '', titleClass = '') {
  if (!sizeContainer || !classContainer) return;

  const targetPct = Math.round(alphaReport.target_coverage * 100);
  const unsureCount = alphaReport.set_size_histogram['0'] ?? 0;
  const total = alphaReport.n_samples || 1;
  const confFinding = lang === 'id'
    ? `Agar aman ${targetPct}%, ${fmtInt(unsureCount, lang)} foto ditandai "Ragu"`
    : `To stay ${targetPct}% safe, ${fmtInt(unsureCount, lang)} photos are flagged "Unsure"`;
  const confScope = lang === 'id'
    ? `n = ${fmtInt(total, lang)} foto uji Eropa baru · target ${targetPct}%`
    : `n = ${fmtInt(total, lang)} unseen European test photos · ${targetPct}% target`;

  // 1. Set size distribution bars ("Unsure" vs "1 guess")
  sizeContainer.innerHTML = '';
  const histEntries = Object.entries(alphaReport.set_size_histogram);
  const maxC = Math.max(1, ...histEntries.map(([, c]) => c));

  const w1 = 440;
  const h1 = 152;
  const padL1 = 40;
  const baseY1 = 114;
  const svg1 = el('svg', { viewBox: `0 0 ${w1} ${h1}`, class: 'svg-chart', role: 'img', 'aria-label': titleSize });
  appendChartHeader(svg1, w1, confFinding, confScope);

  svg1.appendChild(el('text', {
    x: 2, y: 46,
    fill: 'var(--ink-muted)',
    'font-size': 10,
    'font-weight': 600,
  }, titleSize));

  svg1.appendChild(el('line', {
    x1: padL1, x2: w1 - 8, y1: baseY1, y2: baseY1,
    stroke: 'var(--chart-axis)',
    'stroke-width': 1,
  }));
  svg1.appendChild(el('text', {
    x: 11, y: (56 + baseY1) / 2,
    'text-anchor': 'middle',
    fill: 'var(--ink-faint)',
    'font-size': 9.2,
    transform: `rotate(-90 11 ${(56 + baseY1) / 2})`,
  }, t(lang, 'conf_size_y_axis')));

  const slotW = (w1 - padL1 - 12) / histEntries.length;
  histEntries.forEach(([k, cnt], idx) => {
    const x = padL1 + 4 + idx * slotW;
    const bw = slotW - 14;
    const bh = (cnt / maxC) * 44;
    const fill = k === '1' ? 'var(--verify)' : (k === '0' ? 'var(--signal)' : 'var(--series-primary)');
    const xLbl = k === '0'
      ? t(lang, 'conf_size_0')
      : k === '1'
        ? t(lang, 'conf_size_1')
        : t(lang, 'conf_size_multi', { k });

    const grp = el('g');
    grp.appendChild(el('title', {}, `${xLbl} (|C| = ${k}): ${cnt} ${t(lang, 'conf_size_y_axis').toLowerCase()} (${((cnt / total) * 100).toFixed(1)}%)`));
    grp.appendChild(el('rect', {
      x, y: baseY1 - bh,
      width: bw, height: Math.max(2, bh),
      rx: 2, fill, opacity: cnt > 0 ? '0.88' : '0.28',
    }));
    grp.appendChild(el('text', {
      x: x + bw / 2, y: baseY1 - bh - 5,
      'text-anchor': 'middle',
      fill: 'var(--ink)',
      'font-size': 9,
      'font-family': 'var(--font-mono)',
    }, `${cnt} (${((cnt / total) * 100).toFixed(1)}%)`));
    grp.appendChild(el('text', {
      x: x + bw / 2, y: baseY1 + 14,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 9.6,
    }, xLbl));
    svg1.appendChild(grp);
  });

  svg1.appendChild(el('text', {
    x: padL1 + (w1 - padL1 - 12) / 2, y: h1 - 6,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 9.5,
  }, t(lang, 'conf_size_x_axis')));
  sizeContainer.appendChild(svg1);

  // 2. Class-conditional safety-net coverage vs target (with n per class)
  classContainer.innerHTML = '';
  const w2 = 460;
  const rowH = 20;
  const padL = 178;
  const padR = 46;
  const padT = 24;
  const padB = 34;
  const h2 = padT + alphaReport.per_class.length * rowH + padB;
  const plotW = w2 - padL - padR;
  const minCov = Math.min(alphaReport.target_coverage - 0.1, ...alphaReport.per_class.map((c) => c.empirical_coverage));
  const xMin = Math.max(0, Math.floor(minCov * 10) / 10);
  const xOf = (v) => padL + ((Math.max(xMin, Math.min(1, v)) - xMin) / (1 - xMin)) * plotW;

  const svg2 = el('svg', { viewBox: `0 0 ${w2} ${h2}`, class: 'svg-chart', role: 'img', 'aria-label': titleClass });
  svg2.appendChild(el('text', {
    x: 2, y: 13,
    fill: 'var(--ink-muted)',
    'font-size': 10.2,
    'font-weight': 600,
  }, `${titleClass} · ${confScope}`));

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
      'font-size': 9.6,
    }, `${lbl} (n=${d.count ?? '—'})`));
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
    x: tx, y: h2 - 19,
    'text-anchor': 'middle',
    fill: 'var(--ink)',
    'font-size': 9,
    'font-family': 'var(--font-mono)',
  }, t(lang, 'conf_target_label', { pct: (alphaReport.target_coverage * 100).toFixed(0) })));
  svg2.appendChild(el('text', {
    x: padL + plotW / 2, y: h2 - 5,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 9.5,
  }, t(lang, 'conf_x_axis')));
  classContainer.appendChild(svg2);
}

export function renderStressChart(
  container,
  stressData,
  metricKey,
  lang = 'en',
  activeCorr = 'fog_haze',
  activeSeverity = 0,
) {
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
  const yAxisUnit = isPct ? t(lang, 'stress_y_axis_pct') : t(lang, 'stress_y_axis_labels');
  const scopeSub = lang === 'id'
    ? `n = ${fmtInt(stressData.n_test, lang)} foto uji Eropa baru · tingkat 0–4 · ${metricLabel}`
    : `n = ${fmtInt(stressData.n_test, lang)} unseen European test photos · severity 0–4 · ${metricLabel}`;

  const fogS1 = stressData.corruptions.fog_haze[1]?.[metricKey];
  const noiseS1 = stressData.corruptions.gaussian_noise[1]?.[metricKey];
  let findingTitle = t(lang, 'stress_finding');
  if (metricKey === 'accuracy' && fogS1 !== undefined && noiseS1 !== undefined) {
    findingTitle = lang === 'id'
      ? `Di level 1 saja, noise turun ke ${fmtDec(noiseS1 * 100, 1, lang)}% (kabut masih ${fmtDec(fogS1 * 100, 1, lang)}%)`
      : `At severity 1 alone, static noise drops accuracy to ${(noiseS1 * 100).toFixed(1)}% (fog: ${(fogS1 * 100).toFixed(1)}%)`;
  } else if (metricKey === 'ece') {
    const fogS4 = stressData.corruptions.fog_haze[4]?.ece;
    if (fogS4 !== undefined) {
      findingTitle = lang === 'id'
        ? `Model tetap terlalu yakin saat gagal (ECE kabut S4: ${fmtDec(fogS4 * 100, 1, lang)}%)`
        : `Overconfidence spikes under failure (fog S4 ECE: ${(fogS4 * 100).toFixed(1)}%)`;
    }
  }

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
  const h = 312;
  const padL = 62;
  const padR = 30;
  const padT = 44;
  const padB = 44;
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

  appendChartHeader(svg, w, findingTitle, scopeSub);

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
      fill: s === activeSeverity ? 'var(--ink)' : 'var(--ink-muted)',
      'font-weight': s === activeSeverity ? 700 : 400,
      'font-size': 10,
      'font-family': 'var(--font-mono)',
    }, lbl));
  }

  // Axis unit labels
  svg.appendChild(el('text', {
    x: padL + plotW / 2, y: h - 7,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.5,
  }, t(lang, 'stress_x_axis')));
  svg.appendChild(el('text', {
    x: 15, y: padT + plotH / 2,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10.5,
    transform: `rotate(-90 15 ${padT + plotH / 2})`,
  }, yAxisUnit));

  // Live vertical dashed guide line at activeSeverity
  const guideX = xOf(Math.max(0, Math.min(4, activeSeverity)));
  svg.appendChild(el('line', {
    x1: guideX, x2: guideX, y1: padT, y2: h - padB,
    stroke: 'var(--ink)',
    'stroke-width': 1.5,
    'stroke-dasharray': '4 3',
    opacity: '0.68',
  }));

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
    const pathAttrs = { d: dStr, fill: 'none', stroke: s.color, 'stroke-width': s.key === activeCorr ? 2.8 : 2.0, opacity: s.key === activeCorr ? '1' : '0.78' };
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

  // Bold active ring marker on (activeCorr, activeSeverity)
  const activeSeriesMeta = seriesMeta.find((s) => s.key === activeCorr) || seriesMeta[0];
  const activePt = (stressData.corruptions[activeSeriesMeta.key] || []).find((p) => p.severity === activeSeverity);
  if (activePt) {
    const ax = xOf(activePt.severity);
    const ay = yOf(activePt[metricKey]);
    svg.appendChild(el('circle', {
      cx: ax, cy: ay, r: 9.5,
      fill: 'var(--surface)',
      'fill-opacity': '0.88',
      stroke: 'var(--ink)',
      'stroke-width': 2.2,
    }));
    drawMarker(svg, activeSeriesMeta.shape, ax, ay, 8.5, activeSeriesMeta.color, 'var(--surface)', 1.4);

    const activeValTxt = isPct
      ? `${fmtDec(activePt[metricKey] * 100, 1, lang)}%`
      : fmtDec(activePt[metricKey], 2, lang);
    const sevTxt = activePt.severity === 0 ? t(lang, 'sev_clean') : `S${activePt.severity}`;
    const pillTxt = `${sevTxt}: ${activeValTxt}`;
    const pillW = Math.max(66, pillTxt.length * 6.4 + 14);
    const pillX = Math.max(padL + 4, Math.min(w - padR - pillW - 4, ax - pillW / 2));
    const pillY = ay - 28 >= padT + 2 ? ay - 26 : ay + 14;
    svg.appendChild(el('rect', {
      x: pillX, y: pillY, width: pillW, height: 17, rx: 3,
      fill: 'var(--control-active)', opacity: '0.94',
    }));
    svg.appendChild(el('text', {
      x: pillX + pillW / 2, y: pillY + 11.8,
      'text-anchor': 'middle',
      fill: 'var(--control-active-ink)',
      'font-size': 9.4,
      'font-family': 'var(--font-mono)',
      'font-weight': 600,
    }, pillTxt));
  }

  container.appendChild(svg);
}
