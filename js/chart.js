// Small single-series line chart for draw cut-off history (SVG, no dependencies).
// points: [{ date: 'YYYY-MM-DD', value: number, size?: number }], sorted by date.

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

const DAY = 86400000;
const toTime = (iso) => Date.parse(iso + 'T12:00:00Z');

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 10; max += 10; }
  const span = max - min;
  const raw = span / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

/**
 * Draw the chart into `host` (emptied first).
 * opts: { from: ISO date, to: ISO date, fmtDate(iso), fmtShort(iso), fmtNum(n), sizeLabel, scoreLabel }
 */
export function drawTrend(host, points, opts) {
  host.textContent = '';
  const width = Math.max(260, Math.round(host.clientWidth || 320));
  // Height follows the width so wide screens are not a flat strip.
  const height = Math.min(280, Math.max(180, Math.round(width * 0.3)));
  const m = { top: 14, right: 14, bottom: 26, left: 40 };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;

  const t0 = toTime(opts.from);
  const t1 = toTime(opts.to);
  const vals = points.map((p) => p.value);
  // The reader's own score is drawn too when it sits near the cut-offs.
  const mark = opts.mark && Math.abs(opts.mark.value - (vals.reduce((a, b) => a + b, 0) / vals.length)) <= 80 ? opts.mark : null;
  const ticks = niceTicks(Math.min(...vals, mark ? mark.value : Infinity), Math.max(...vals, mark ? mark.value : -Infinity));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const x = (iso) => m.left + ((toTime(iso) - t0) / Math.max(DAY, t1 - t0)) * w;
  const y = (v) => m.top + h - ((v - yMin) / Math.max(1, yMax - yMin)) * h;

  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`, width, height, class: 'trend-svg',
    role: 'img', tabindex: '0', 'aria-label': opts.ariaLabel || '',
  });
  if (opts.animate) svg.classList.add('animate');

  const last0 = points[points.length - 1];
  // Grid and y labels (recessive)
  for (const tv of ticks) {
    svg.append(el('line', { x1: m.left, x2: width - m.right, y1: y(tv), y2: y(tv), class: 'trend-grid' }));
    const label = el('text', { x: m.left - 8, y: y(tv) + 4, class: 'trend-axis', 'text-anchor': 'end' });
    label.textContent = opts.fmtNum(tv);
    svg.append(label);
  }
  // X labels: start and end of the range
  for (const [iso, anchor] of [[opts.from, 'start'], [opts.to, 'end']]) {
    const label = el('text', { x: anchor === 'start' ? m.left : width - m.right, y: height - 6, class: 'trend-axis', 'text-anchor': anchor });
    label.textContent = opts.fmtShort(iso);
    svg.append(label);
  }
  // Middle date ticks, evenly spaced in time, as many as the width allows
  const mid = width >= 480 ? 3 : width >= 300 ? 1 : 0;
  for (let i = 1; i <= mid; i++) {
    const iso = new Date(t0 + ((t1 - t0) * i) / (mid + 1)).toISOString().slice(0, 10);
    const tx = m.left + (i / (mid + 1)) * w;
    svg.append(el('line', { x1: tx, x2: tx, y1: m.top + h, y2: m.top + h + 4, class: 'trend-grid' }));
    const label = el('text', { x: tx, y: height - 6, class: 'trend-axis', 'text-anchor': 'middle' });
    label.textContent = opts.fmtShort(iso);
    svg.append(label);
  }

  // Water-level area under the line, then the line itself
  if (points.length > 1) {
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
    const base = (m.top + h).toFixed(1);
    svg.append(el('path', { d: `${d}L${x(last0.date).toFixed(1)},${base}L${x(points[0].date).toFixed(1)},${base}Z`, class: 'trend-area' }));
    svg.append(el('path', { d, class: 'trend-line', pathLength: 1 }));
  }
  // The reader's score as a buoy line
  if (mark) {
    svg.append(el('line', { x1: m.left, x2: width - m.right, y1: y(mark.value), y2: y(mark.value), class: 'trend-mark' }));
    const label = el('text', { x: m.left + 6, y: y(mark.value) - 6, class: 'trend-mark-label' });
    label.textContent = mark.label;
    svg.append(label);
  }
  // Markers (with a surface ring so overlapping dots stay distinct)
  const dots = points.map((p) => {
    const c = el('circle', { cx: x(p.date), cy: y(p.value), r: 4, class: 'trend-dot' });
    svg.append(c);
    return c;
  });
  // Direct label on the latest point only
  const last = points[points.length - 1];
  const lastLabel = el('text', {
    x: Math.min(x(last.date), width - m.right), y: y(last.value) - 10,
    class: 'trend-value', 'text-anchor': x(last.date) > width - 40 ? 'end' : 'middle',
  });
  lastLabel.textContent = opts.fmtNum(last.value);
  svg.append(lastLabel);

  // Crosshair + tooltip
  const cross = el('line', { y1: m.top, y2: m.top + h, class: 'trend-cross', visibility: 'hidden' });
  svg.append(cross);
  const hit = el('rect', { x: m.left - 8, y: 0, width: w + 16, height, fill: 'transparent' });
  svg.append(hit);
  host.append(svg);

  const tip = document.createElement('div');
  tip.className = 'trend-tip';
  tip.hidden = true;
  const tipValue = document.createElement('strong');
  const tipMeta = document.createElement('span');
  tip.append(tipValue, tipMeta);
  host.append(tip);

  let active = -1;
  const show = (i) => {
    active = i;
    const p = points[i];
    const px = x(p.date);
    cross.setAttribute('x1', px);
    cross.setAttribute('x2', px);
    cross.setAttribute('visibility', 'visible');
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
    tipValue.textContent = `${opts.fmtNum(p.value)} ${opts.scoreLabel}`;
    tipMeta.textContent = p.size != null ? `${opts.fmtDate(p.date)} · ${opts.fmtNum(p.size)} ${opts.sizeLabel}` : opts.fmtDate(p.date);
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(width - tw, px - tw / 2))}px`;
    tip.style.top = `${Math.max(0, y(p.value) - tip.offsetHeight - 14)}px`;
  };
  const hide = () => {
    active = -1;
    cross.setAttribute('visibility', 'hidden');
    dots.forEach((d) => d.classList.remove('on'));
    tip.hidden = true;
  };
  const nearest = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i; });
    return best;
  };
  svg.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
  svg.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('focus', () => show(points.length - 1));
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { show(Math.max(0, (active < 0 ? points.length : active) - 1)); e.preventDefault(); }
    if (e.key === 'ArrowRight') { show(Math.min(points.length - 1, active + 1)); e.preventDefault(); }
    if (e.key === 'Escape') hide();
  });
}
