// Crisp dependency-free SVG charts ("The Survey Plate" — zero gradients, shadows, or rounded bar bloat)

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
      'font-size': 12.2,
      'font-weight': 600,
      'font-family': 'var(--font-serif)',
    }, title));
  }
  if (subtitle) {
    svg.appendChild(el('text', {
      x: 2,
      y: 28,
      fill: 'var(--ink-faint)',
      'font-size': 9.2,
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
  const padR = 52;
  const padT = 42;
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
      'font-size': 9.6,
      'font-family': 'var(--font-mono)',
    }, `${Math.round(tk * 100)}%`));
  }

  svg.appendChild(el('text', {
    x: padL + plotW / 2, y: h - 8,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10,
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

    const clsIdx = d.class_idx !== undefined ? d.class_idx : idx;
    const clsColor = `var(--cls-${clsIdx})`;

    const tooltipParts = [
      t(lang, 'per_class_tooltip', {
        cls: label,
        f1: `${fmtDec(d.f1 * 100, 1, lang)}%`,
        prec: `${fmtDec(d.precision * 100, 1, lang)}%`,
        rec: `${fmtDec(d.recall * 100, 1, lang)}%`,
        n: support,
      }),
      t(lang, 'per_class_ci_tooltip', {
        lo: fmtDec(ci.low * 100, 1, lang),
        hi: fmtDec(ci.high * 100, 1, lang),
      }),
    ];
    if (isLowErr) tooltipParts.push(t(lang, 'per_class_low_n_flag', { k: errCount }));

    const grp = el('g');
    grp.appendChild(el('title', {}, tooltipParts.join(' · ')));

    const rowLabelText = `${label} (n=${support})${isLowErr ? ' †' : ''}`;
    grp.appendChild(el('rect', {
      x: padL - 12,
      y: cy - 3.5,
      width: 7,
      height: 7,
      rx: 2,
      fill: clsColor,
    }));
    grp.appendChild(el('text', {
      x: padL - 16, y: cy + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 10,
    }, rowLabelText));

    // Vivid 10-class earth-toned F1 bar (tidy 3px corner radius)
    const xF1 = xOf(d.f1);
    grp.appendChild(el('rect', {
      x: padL, y: cy - 5,
      width: Math.max(2, xF1 - padL), height: 10,
      rx: 3,
      fill: clsColor,
      opacity: '0.92',
    }));

    // Wilson 95% CI whisker around recall
    const xCiLo = xOf(ci.low);
    const xCiHi = xOf(ci.high);
    grp.appendChild(el('line', {
      x1: xCiLo, x2: xCiHi, y1: cy, y2: cy,
      stroke: 'var(--ink)',
      'stroke-width': 1.25,
      opacity: '0.78',
    }));
    grp.appendChild(el('line', {
      x1: xCiLo, x2: xCiLo, y1: cy - 3.5, y2: cy + 3.5,
      stroke: 'var(--ink)',
      'stroke-width': 1.15,
      opacity: '0.78',
    }));
    grp.appendChild(el('line', {
      x1: xCiHi, x2: xCiHi, y1: cy - 3.5, y2: cy + 3.5,
      stroke: 'var(--ink)',
      'stroke-width': 1.15,
      opacity: '0.78',
    }));

    // Precision: solid ink dot
    grp.appendChild(el('circle', {
      cx: xOf(d.precision), cy,
      r: 3,
      fill: 'var(--ink)',
      stroke: 'var(--surface)',
      'stroke-width': 1,
    }));

    // Recall: open survey-orange ring marker (shape + color redundancy)
    grp.appendChild(el('circle', {
      cx: xOf(d.recall), cy,
      r: 3.4,
      fill: 'var(--surface)',
      stroke: 'var(--signal-mark)',
      'stroke-width': 1.6,
    }));

    // F1 numeric label
    grp.appendChild(el('text', {
      x: w - 4, y: cy + 3.5,
      'text-anchor': 'end',
      fill: 'var(--ink)',
      'font-size': 9.8,
      'font-family': 'var(--font-mono)',
    }, `${fmtDec(d.f1 * 100, 1, lang)}%`));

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
  const topShare = topBin && totalN > 0 ? ((topBin.count / totalN) * 100) : null;
  const findingTitle = topShare !== null
    ? (lang === 'id'
      ? `${fmtDec(topShare, 1, lang)}% foto berada di rentang yakin teratas—sesuai kenyataan`
      : `${fmtDec(topShare, 1, lang)}% of photos sit in the top confidence bin—matching reality`)
    : t(lang, 'rel_finding');
  const scopeSub = lang === 'id'
    ? `n = ${fmtInt(totalN, lang)} foto uji Eropa baru · ${calData.test_after.reliability_bins.length} rentang`
    : `n = ${fmtInt(totalN, lang)} unseen European test photos · ${calData.test_after.reliability_bins.length} bins`;

  const w = 480;
  const h = 336;
  const padL = 52;
  const padR = 18;
  const padT = 44;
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
      'font-size': 9.6,
      'font-family': 'var(--font-mono)',
    }, `${Math.round(tk * 100)}%`));
    svg.appendChild(el('text', {
      x, y: h - padB + 15,
      'text-anchor': 'middle',
      fill: 'var(--ink-faint)',
      'font-size': 9.6,
      'font-family': 'var(--font-mono)',
    }, `${Math.round(tk * 100)}%`));
  }

  svg.appendChild(el('text', {
    x: padL + plotW / 2, y: h - 7,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10,
  }, t(lang, 'rel_x_axis')));
  svg.appendChild(el('text', {
    x: 13, y: padT + plotH / 2,
    'text-anchor': 'middle',
    fill: 'var(--ink-muted)',
    'font-size': 10,
    transform: `rotate(-90 13 ${padT + plotH / 2})`,
  }, t(lang, 'rel_y_axis')));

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
      fill: 'var(--ink-faint)', opacity: '0.13',
    }));
  }
  svg.appendChild(densityGrp);

  // Shaded calibration gap polygon between active curve and ideal diagonal (opacity 0.14)
  const activeSeriesBins = mode === 'before' ? calData.test_before.reliability_bins : calData.test_after.reliability_bins;
  const activePts = activeSeriesBins.filter((b) => b.count > 0 && b.avg_confidence !== null && b.avg_accuracy !== null);
  if (activePts.length >= 2) {
    const forward = activePts.map((b) => `${xOf(b.avg_confidence).toFixed(1)},${yOf(b.avg_accuracy).toFixed(1)}`);
    const back = activePts.slice().reverse().map((b) => `${xOf(b.avg_confidence).toFixed(1)},${yOf(b.avg_confidence).toFixed(1)}`);
    svg.appendChild(el('polygon', {
      points: [...forward, ...back].join(' '),
      fill: mode === 'before' ? 'var(--signal-mark)' : 'var(--field)',
      'fill-opacity': '0.14',
      stroke: 'none',
    }));
  }

  // Ideal diagonal: thin dashed ink line
  svg.appendChild(el('line', {
    x1: xOf(0), y1: yOf(0), x2: xOf(1), y2: yOf(1),
    stroke: 'var(--ink)',
    'stroke-width': 1.2,
    'stroke-dasharray': '3 3',
    opacity: '0.72',
  }));
  svg.appendChild(el('text', {
    x: xOf(0.24), y: yOf(0.29),
    fill: 'var(--ink-faint)',
    'font-size': 9.1,
    'font-family': 'var(--font-mono)',
    transform: `rotate(-31 ${xOf(0.24)} ${yOf(0.29)})`,
  }, t(lang, 'rel_ideal')));

  function drawSeries(bins, color, { dashed = false, shape = 'circle', visible = true } = {}) {
    const g = el('g', {
      class: 'rel-anim',
      opacity: visible ? '1' : '0',
      'pointer-events': visible ? 'auto' : 'none',
    });
    const pts = bins.filter((b) => b.count > 0 && b.avg_confidence !== null && b.avg_accuracy !== null);
    if (pts.length >= 2) {
      const dStr = pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xOf(b.avg_confidence)} ${yOf(b.avg_accuracy)}`).join(' ');
      const attrs = { d: dStr, fill: 'none', stroke: color, 'stroke-width': 2.1 };
      if (dashed) attrs['stroke-dasharray'] = '5 3';
      g.appendChild(el('path', attrs));
    }
    for (const b of pts) {
      const cx = xOf(b.avg_confidence);
      const cy = yOf(b.avg_accuracy);
      g.appendChild(el('line', {
        x1: cx, x2: cx, y1: cy, y2: yOf(b.avg_confidence),
        stroke: color, 'stroke-width': 0.9, opacity: '0.45',
      }));
      const sz = Math.max(5.2, Math.min(10.5, 4.4 + Math.sqrt(b.count) * 0.13));
      const marker = drawMarker(g, shape, cx, cy, sz, color, 'var(--surface)', 1.25);
      marker.appendChild(el('title', {}, t(lang, 'rel_bin_tooltip', {
        lo: fmtDec(b.bin_lower, 2, lang),
        hi: fmtDec(b.bin_upper, 2, lang),
        n: b.count,
        conf: fmtDec(b.avg_confidence * 100, 1, lang),
        acc: fmtDec(b.avg_accuracy * 100, 1, lang),
      })));
    }
    svg.appendChild(g);
  }

  drawSeries(calData.test_before.reliability_bins, 'var(--signal-mark)', {
    dashed: true,
    shape: 'square',
    visible: mode === 'both' || mode === 'before',
  });
  drawSeries(calData.test_after.reliability_bins, 'var(--field)', {
    dashed: false,
    shape: 'circle',
    visible: mode === 'both' || mode === 'after',
  });

  // Direct callout annotation pointing to the biggest calibration gap bin
  if (activePts.length > 0) {
    const worstBin = activePts.reduce((best, b) => {
      const gapB = Math.abs(b.gap ?? (b.avg_confidence - b.avg_accuracy));
      const gapBest = Math.abs(best.gap ?? (best.avg_confidence - best.avg_accuracy));
      return gapB > gapBest ? b : best;
    }, activePts[0]);
    const gapPp = fmtDec(Math.abs(worstBin.gap ?? (worstBin.avg_confidence - worstBin.avg_accuracy)) * 100, 1, lang);
    const confStr = fmtDec(worstBin.avg_confidence * 100, 1, lang);
    const accStr = fmtDec(worstBin.avg_accuracy * 100, 1, lang);
    const px = xOf(worstBin.avg_confidence);
    const py = yOf(worstBin.avg_accuracy);
    const annColor = mode === 'before' ? 'var(--signal)' : 'var(--ink)';

    const line1 = lang === 'id'
      ? `Selisih maks: ${gapPp} pp (n=${worstBin.count})`
      : `Max gap: ${gapPp} pp (n=${worstBin.count})`;
    const line2 = lang === 'id'
      ? `yakin ${confStr}% vs nyata ${accStr}%`
      : `${confStr}% conf vs ${accStr}% acc`;

    const boxW = 166;
    const boxH = 31;
    const lx = px > padL + plotW * 0.56
      ? Math.max(padL + 6, px - boxW - 14)
      : Math.min(w - padR - boxW - 4, px + 14);
    const ly = py > h - padB - 58
      ? Math.max(padT + 8, py - boxH - 18)
      : Math.min(h - padB - boxH - 8, py + 22);

    const anchorX = lx + (px > lx + boxW / 2 ? boxW : 0);
    const anchorY = ly + (py > ly + boxH / 2 ? boxH : 0);

    const annGrp = el('g', { class: 'rel-anim' });
    // Highlight ring on worst-gap point
    annGrp.appendChild(el('circle', {
      cx: px, cy: py, r: 7.5,
      fill: 'none', stroke: annColor, 'stroke-width': 1.25,
    }));
    annGrp.appendChild(el('line', {
      x1: px, y1: py, x2: anchorX, y2: anchorY,
      stroke: annColor, 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: '0.75',
    }));
    annGrp.appendChild(el('rect', {
      x: lx, y: ly, width: boxW, height: boxH,
      fill: 'var(--surface)', stroke: annColor, 'stroke-width': 0.9,
    }));
    annGrp.appendChild(el('text', {
      x: lx + 6, y: ly + 12,
      fill: annColor,
      'font-size': 8.6,
      'font-family': 'var(--font-mono)',
      'font-weight': 600,
    }, line1));
    annGrp.appendChild(el('text', {
      x: lx + 6, y: ly + 24,
      fill: 'var(--ink-muted)',
      'font-size': 8.2,
      'font-family': 'var(--font-mono)',
    }, line2));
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
  const h1 = 154;
  const padL1 = 40;
  const baseY1 = 116;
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
    const fill = k === '1' ? 'var(--field)' : (k === '0' ? 'var(--signal-mark)' : 'var(--ink)');
    const xLbl = k === '0'
      ? t(lang, 'conf_size_0')
      : k === '1'
        ? t(lang, 'conf_size_1')
        : t(lang, 'conf_size_multi', { k });

    const grp = el('g');
    grp.appendChild(el('title', {}, `${xLbl} (|C| = ${k}): ${cnt} ${t(lang, 'conf_size_y_axis').toLowerCase()} (${fmtDec((cnt / total) * 100, 1, lang)}%)`));
    grp.appendChild(el('rect', {
      x, y: baseY1 - bh,
      width: bw, height: Math.max(2, bh),
      fill, opacity: cnt > 0 ? '0.88' : '0.28',
    }));
    grp.appendChild(el('text', {
      x: x + bw / 2, y: baseY1 - bh - 5,
      'text-anchor': 'middle',
      fill: 'var(--ink)',
      'font-size': 9,
      'font-family': 'var(--font-mono)',
    }, `${cnt} (${fmtDec((cnt / total) * 100, 1, lang)}%)`));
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
    'stroke-width': 1.3,
    'stroke-dasharray': '3 3',
  }));

  alphaReport.per_class.forEach((d, idx) => {
    const cy = padT + idx * rowH + rowH / 2;
    const lbl = classLabel(classLabels, d.class_name, lang);
    const ok = d.empirical_coverage >= alphaReport.target_coverage - 0.005;

    const grp = el('g');
    grp.appendChild(el('title', {}, t(lang, 'conf_bar_tooltip', {
      cls: lbl,
      cov: fmtDec(d.empirical_coverage * 100, 1, lang),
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
      fill: ok ? 'var(--field)' : 'var(--signal-mark)',
      opacity: '0.86',
    }));
    grp.appendChild(el('text', {
      x: w2 - 2, y: cy + 3,
      'text-anchor': 'end',
      fill: 'var(--ink)',
      'font-size': 9.3,
      'font-family': 'var(--font-mono)',
    }, `${fmtDec(d.empirical_coverage * 100, 1, lang)}%`));
    svg2.appendChild(grp);
  });

  svg2.appendChild(el('text', {
    x: tx, y: h2 - 19,
    'text-anchor': 'middle',
    fill: 'var(--ink)',
    'font-size': 8.9,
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
  onSelectPoint = null,
) {
  if (!container) return;
  container.innerHTML = '';

  const seriesMeta = [
    { key: 'fog_haze', color: 'var(--cls-8)', dash: '', shape: 'circle', label: t(lang, 'corr_fog') },
    { key: 'brightness_drop', color: 'var(--cls-4)', dash: '5 3', shape: 'square', label: t(lang, 'corr_bright') },
    { key: 'gaussian_noise', color: 'var(--signal-mark)', dash: '', shape: 'diamond', label: t(lang, 'corr_noise') },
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
  const showBelow50 = metricKey === 'accuracy' || metricKey === 'macro_f1' || metricKey === 'conformal_05_coverage';
  const scopeSub = lang === 'id'
    ? `n = ${fmtInt(stressData.n_test, lang)} foto uji Eropa baru · tingkat 0–4 · ${metricLabel}`
    : `n = ${fmtInt(stressData.n_test, lang)} unseen European test photos · severity 0–4 · ${metricLabel}`;

  const fogS1 = stressData.corruptions.fog_haze[1]?.[metricKey];
  const noiseS1 = stressData.corruptions.gaussian_noise[1]?.[metricKey];
  let findingTitle = t(lang, 'stress_finding');
  if (metricKey === 'accuracy' && fogS1 !== undefined && noiseS1 !== undefined) {
    findingTitle = lang === 'id'
      ? `Di level 1 saja, noise turun ke ${fmtDec(noiseS1 * 100, 1, lang)}% (kabut masih ${fmtDec(fogS1 * 100, 1, lang)}%)`
      : `At severity 1 alone, static noise drops accuracy to ${fmtDec(noiseS1 * 100, 1, lang)}% (fog: ${fmtDec(fogS1 * 100, 1, lang)}%)`;
  } else if (metricKey === 'ece') {
    const fogS4 = stressData.corruptions.fog_haze[4]?.ece;
    if (fogS4 !== undefined) {
      findingTitle = lang === 'id'
        ? `Model tetap terlalu yakin saat gagal (ECE kabut S4: ${fmtDec(fogS4 * 100, 1, lang)}%)`
        : `Overconfidence spikes under failure (fog S4 ECE: ${fmtDec(fogS4 * 100, 1, lang)}%)`;
    }
  }

  // Finding header above the 3 small multiples
  const header = document.createElement('div');
  header.className = 'stress-chart-head';
  const titleEl = document.createElement('div');
  titleEl.className = 'stress-chart-finding';
  titleEl.style.fontFamily = 'var(--font-serif)';
  titleEl.style.fontWeight = '600';
  titleEl.style.fontSize = '0.96rem';
  titleEl.style.color = 'var(--ink)';
  titleEl.textContent = findingTitle;
  const subEl = document.createElement('div');
  subEl.className = 'mono';
  subEl.style.fontSize = '0.7rem';
  subEl.style.color = 'var(--ink-faint)';
  subEl.style.marginTop = '2px';
  subEl.textContent = scopeSub;
  header.append(titleEl, subEl);
  container.appendChild(header);

  // Common Y scale across all 3 small multiples
  const allVals = seriesMeta.flatMap((s) => stressData.corruptions[s.key].map((p) => p[metricKey]));
  const cleanBaseline = stressData.corruptions.fog_haze[0]?.[metricKey];
  let yMin = 0;
  let yMax = Math.max(...allVals, isPct ? 1.0 : 2.0);
  if (metricKey === 'ece') {
    yMin = 0;
    yMax = Math.min(1.0, Math.max(0.25, Math.ceil(Math.max(...allVals) * 10) / 10));
  } else if (metricKey === 'conformal_05_avg_size') {
    yMin = 0;
    yMax = Math.min(10.0, Math.max(2.0, Math.ceil(Math.max(...allVals))));
  }

  const multiplesWrap = document.createElement('div');
  multiplesWrap.className = 'stress-multiples';
  multiplesWrap.style.marginTop = '10px';

  seriesMeta.forEach((s, panelIdx) => {
    const pts = stressData.corruptions[s.key] || [];
    const isActivePanel = s.key === activeCorr;
    const panelW = 360;
    const panelH = 264;
    const padL = panelIdx === 0 ? 48 : 38;
    const padR = 18;
    const padT = 36;
    const padB = 40;
    const plotW = panelW - padL - padR;
    const plotH = panelH - padT - padB;
    const xOf = (sev) => padL + (sev / 4) * plotW;
    const yOf = (val) => padT + (1 - (val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

    const panel = document.createElement('div');
    panel.className = `stress-multiple-panel${isActivePanel ? ' is-active' : ''}`;

    const svg = el('svg', {
      viewBox: `0 0 ${panelW} ${panelH}`,
      class: 'svg-chart stress-multiple-svg',
      role: 'group',
      'aria-label': `${s.label} — ${t(lang, 'stress_aria', { metric: metricLabel })}`,
    });

    // Panel label (direct title, sans)
    svg.appendChild(el('text', {
      x: padL, y: 18,
      fill: isActivePanel ? 'var(--ink)' : 'var(--ink-muted)',
      'font-size': 13,
      'font-weight': isActivePanel ? 700 : 600,
    }, s.label));

    // Current value readout for active severity on top-right of panel
    const sevPt = pts.find((p) => p.severity === activeSeverity);
    if (sevPt) {
      const readoutVal = isPct
        ? `${fmtDec(sevPt[metricKey] * 100, 1, lang)}%`
        : fmtDec(sevPt[metricKey], 2, lang);
      svg.appendChild(el('text', {
        x: panelW - padR, y: 18,
        'text-anchor': 'end',
        fill: isActivePanel ? s.color : 'var(--ink-faint)',
        'font-size': 11.4,
        'font-family': 'var(--font-mono)',
        'font-weight': isActivePanel ? 600 : 400,
      }, `${sevPt.severity === 0 ? 'S0' : `S${sevPt.severity}`}: ${readoutVal}`));
    }

    // Shared horizontal gridlines & Y-axis ticks (full contrast on left panel, quiet on siblings)
    const tickFracs = [0, 0.25, 0.5, 0.75, 1];
    tickFracs.forEach((f) => {
      const val = yMin + f * (yMax - yMin);
      const y = yOf(val);
      svg.appendChild(el('line', {
        x1: padL, x2: panelW - padR, y1: y, y2: y,
        stroke: f === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
        'stroke-width': 1,
      }));
      const txt = isPct ? `${Math.round(val * 100)}%` : fmtDec(val, 1, lang);
      svg.appendChild(el('text', {
        x: padL - 7, y: y + 3.5,
        'text-anchor': 'end',
        fill: 'var(--ink-faint)',
        'font-size': panelIdx === 0 ? 10.6 : 9.6,
        opacity: panelIdx === 0 ? '1' : '0.68',
        'font-family': 'var(--font-mono)',
      }, txt));
    });

    // Vertical severity gridlines + X-axis labels
    for (let sv = 0; sv <= 4; sv++) {
      const x = xOf(sv);
      svg.appendChild(el('line', {
        x1: x, x2: x, y1: padT, y2: panelH - padB,
        stroke: sv === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
        'stroke-width': 1,
      }));
      svg.appendChild(el('text', {
        x, y: panelH - padB + 17,
        'text-anchor': 'middle',
        fill: sv === activeSeverity ? 'var(--ink)' : 'var(--ink-faint)',
        'font-weight': sv === activeSeverity ? 700 : 400,
        'font-size': 10.8,
        'font-family': 'var(--font-mono)',
      }, sv === 0 ? 'S0' : `S${sv}`));
    }

    // Fine dotted clean baseline (S0) reference across all 3 panels
    if (cleanBaseline !== undefined && Number.isFinite(cleanBaseline)) {
      const by = yOf(cleanBaseline);
      svg.appendChild(el('line', {
        x1: padL, x2: panelW - padR, y1: by, y2: by,
        stroke: 'var(--ink-muted)',
        'stroke-width': 1.1,
        'stroke-dasharray': '2 3',
        opacity: '0.72',
      }));
      const baseVal = isPct
        ? `${fmtDec(cleanBaseline * 100, 1, lang)}%`
        : fmtDec(cleanBaseline, 2, lang);
      const baseLabelY = by - 5 >= padT - 1 ? by - 5 : by + 13;
      svg.appendChild(el('text', {
        x: panelW - padR, y: baseLabelY,
        'text-anchor': 'end',
        fill: 'var(--ink-muted)',
        'font-size': 9.8,
        'font-family': 'var(--font-mono)',
      }, t(lang, 'stress_baseline_ref', { val: baseVal })));
    }

    // 95% target reference for conformal coverage
    if (metricKey === 'conformal_05_coverage') {
      const ty = yOf(0.95);
      svg.appendChild(el('line', {
        x1: padL, x2: panelW - padR, y1: ty, y2: ty,
        stroke: 'var(--field)',
        'stroke-width': 1.1,
        'stroke-dasharray': '4 3',
      }));
    }

    // Live vertical hairline at activeSeverity synced with #stress-slider
    const guideX = xOf(Math.max(0, Math.min(4, activeSeverity)));
    svg.appendChild(el('line', {
      x1: guideX, x2: guideX, y1: padT, y2: panelH - padB,
      stroke: isActivePanel ? 'var(--ink)' : 'var(--ink-faint)',
      'stroke-width': isActivePanel ? 1.4 : 1,
      'stroke-dasharray': '3 3',
      opacity: isActivePanel ? '0.8' : '0.45',
    }));

    // Series line path
    if (pts.length >= 2) {
      const dStr = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.severity)} ${yOf(p[metricKey])}`).join(' ');
      const pathAttrs = {
        d: dStr,
        fill: 'none',
        stroke: s.color,
        'stroke-width': isActivePanel ? 2.4 : 1.75,
        opacity: isActivePanel ? '1' : '0.78',
      };
      if (s.dash) pathAttrs['stroke-dasharray'] = s.dash;
      svg.appendChild(el('path', pathAttrs));
    }

    // Annotate first severity point strictly < 50% (computed from stressData)
    if (showBelow50) {
      const belowPt = pts.find((p) => p[metricKey] < 0.5);
      if (belowPt) {
        const bx = xOf(belowPt.severity);
        const by = yOf(belowPt[metricKey]);
        const noteText = t(lang, 'weather_below_50', { s: belowPt.severity });
        const placeRight = belowPt.severity <= 2;
        const tx = placeRight ? bx + 6 : bx - 8;
        const ty = placeRight
          ? Math.max(padT + 14, by - 15)
          : Math.min(panelH - padB - 7, by + 16);
        svg.appendChild(el('line', {
          x1: bx, y1: by, x2: bx, y2: panelH - padB,
          stroke: 'var(--signal-mark)',
          'stroke-width': 0.9,
          'stroke-dasharray': '1.5 2',
          opacity: '0.65',
        }));
        svg.appendChild(el('text', {
          x: tx, y: ty,
          'text-anchor': placeRight ? 'start' : 'end',
          fill: 'var(--signal)',
          'font-size': 10.4,
          'font-family': 'var(--font-mono)',
          'font-weight': 600,
          'paint-order': 'stroke fill',
          stroke: isActivePanel ? 'var(--surface)' : 'var(--paper)',
          'stroke-width': 3.6,
          'stroke-linejoin': 'round',
        }, noteText));
      }
    }

    // Points + accessible click-to-jump targets
    pts.forEach((p) => {
      const cx = xOf(p.severity);
      const cy = yOf(p[metricKey]);
      const valTxt = isPct ? `${fmtDec(p[metricKey] * 100, 2, lang)}%` : fmtDec(p[metricKey], 2, lang);
      const sevLbl = p.severity === 0 ? t(lang, 'sev_clean') : `S${p.severity}`;
      const paramLbl = p.severity === 0 ? t(lang, 'stress_clean_param') : p.param_label;
      const tip = t(lang, 'stress_pt_tooltip', {
        corr: s.label,
        sev: sevLbl,
        param: paramLbl,
        val: valTxt,
      });

      const isActivePt = isActivePanel && p.severity === activeSeverity;
      if (isActivePt) {
        svg.appendChild(el('circle', {
          cx, cy, r: 8.5,
          fill: 'var(--surface)',
          'fill-opacity': '0.9',
          stroke: 'var(--ink)',
          'stroke-width': 2,
        }));
      }

      const ptGrp = el('g', {
        style: typeof onSelectPoint === 'function' ? 'cursor:pointer;' : '',
        ...(typeof onSelectPoint === 'function'
          ? { role: 'button', tabindex: '0', 'aria-label': tip }
          : {}),
      });
      ptGrp.appendChild(el('title', {}, tip));
      drawMarker(ptGrp, s.shape, cx, cy, isActivePt ? 7.5 : 6.4, s.color, 'var(--surface)', 1.3);
      ptGrp.appendChild(el('circle', { cx, cy, r: 12, fill: 'transparent' }));

      if (typeof onSelectPoint === 'function') {
        const trigger = () => onSelectPoint(s.key, p.severity);
        ptGrp.addEventListener('click', trigger);
        ptGrp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            trigger();
          }
        });
      }
      svg.appendChild(ptGrp);
    });

    // Bottom axis caption on middle panel only (desktop) / subtle hint
    if (panelIdx === 1) {
      svg.appendChild(el('text', {
        x: padL + plotW / 2, y: panelH - 6,
        'text-anchor': 'middle',
        fill: 'var(--ink-muted)',
        'font-size': 8.8,
      }, t(lang, 'stress_x_axis')));
    }

    panel.appendChild(svg);
    multiplesWrap.appendChild(panel);
  });

  container.appendChild(multiplesWrap);
}
