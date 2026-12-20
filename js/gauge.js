// Home page "water gauge": your score is the water surface, recent draw
// cut-offs are marks on a staff gauge. Plain SVG, no dependencies.

import { countUp } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};

/**
 * host: element to draw into (emptied first).
 * opts: {
 *   score, cutoffs: [{ value, name, note? }] in priority order,
 *   fmtNum, youLabel, gapLabel(n), clearedLabel, sep, ariaLabel
 * }
 */
export function drawGauge(host, opts) {
  host.textContent = '';
  const W = Math.max(260, Math.round(host.clientWidth || 360));
  const small = W < 440;
  const H = small ? 500 : 640;
  const top = 36;
  const bottom = H - 28;
  const staffX = small ? 46 : 64;
  const staffW = small ? 26 : 34;
  const labelX = staffX + staffW + (small ? 14 : 24);

  const vals = [opts.score, ...opts.cutoffs.map((c) => c.value)];
  const lo = Math.floor((Math.min(...vals) - 40) / 50) * 50;
  const hi = Math.ceil((Math.max(...vals) + 30) / 50) * 50;
  const y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const surface = y(opts.score);

  // Pick which cut-offs get a mark so labels never overlap each other or the score.
  const bands = [[surface - 40, surface + (small ? 74 : 92)]];
  const free = (a, b) => bands.every(([c, d]) => b < c || a > d);
  const marks = [];
  for (const c of opts.cutoffs) {
    const ly = y(c.value);
    const band = [ly - (small ? 34 : 42), ly + 4];
    if (ly < top - 4 || ly > bottom || !free(...band)) continue;
    bands.push(band);
    marks.push({ ...c, y: ly });
  }
  const above = marks.filter((m) => m.value > opts.score).sort((a, b) => a.value - b.value)[0];

  const svg = el('svg', {
    viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'gauge-svg', role: 'img',
    'aria-label': opts.ariaLabel,
  });
  const defs = el('defs');
  const grad = el('linearGradient', { id: 'gaugeWater', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(el('stop', { offset: 0, class: 'gw-top' }), el('stop', { offset: 1, class: 'gw-bottom' }));
  defs.append(grad);
  svg.append(defs);

  // Water: a periodic wave that drifts sideways, rising into place on first paint.
  const P = Math.round(W / 2);
  const amp = small ? 8 : 11;
  let d = `M${-P} ${surface}`;
  for (let x = -P; x < W + P; x += P) {
    d += ` C ${x + P * 0.25} ${surface - amp}, ${x + P * 0.25} ${surface - amp}, ${x + P / 2} ${surface}`;
    d += ` S ${x + P * 0.75} ${surface + amp}, ${x + P} ${surface}`;
  }
  const rise = el('g', { class: 'gauge-rise', style: `--rise:${Math.round(H - surface + 20)}px` });
  const drift = el('g', { class: 'gauge-drift', style: `--period:${P}px` });
  drift.append(el('path', { d: `${d} V${H} H${-P} Z`, class: 'gauge-water' }));
  const drift2 = el('g', { class: 'gauge-drift slow', style: `--period:${P}px` });
  drift2.append(el('path', { d, class: 'gauge-foam', transform: 'translate(0 16)' }));
  rise.append(drift, drift2);
  svg.append(rise);

  // Staff
  svg.append(el('rect', { x: staffX, y: top - 20, width: staffW, height: bottom - top + 40, rx: 9, class: 'gauge-staff' }));
  const step = (bottom - top) / (hi - lo) * 10 >= 9 ? 10 : 25;
  for (let v = lo; v <= hi; v += step) {
    const ty = y(v);
    const big = v % 50 === 0;
    const wet = ty > surface;
    svg.append(el('rect', {
      x: big ? staffX + 4 : staffX + staffW / 2, y: ty - 1.5, width: big ? staffW - 8 : staffW / 2 - 4, height: 3, rx: 1.5,
      class: wet ? 'gauge-tick wet' : 'gauge-tick',
    }));
    if (big) svg.append(el('text', { x: staffX - 8, y: ty + 5, 'text-anchor': 'end', class: wet ? 'gauge-axis wet' : 'gauge-axis' }, opts.fmtNum(v)));
  }

  // Cut-off marks
  for (const m of marks) {
    const wet = m.y > surface;
    const main = m === above;
    svg.append(el('line', {
      x1: staffX + staffW, x2: W, y1: m.y, y2: m.y,
      class: `gauge-line${main ? ' main' : ''}${wet ? ' wet' : ''}`,
    }));
    const num = el('text', { x: labelX, y: m.y - 10, class: `gauge-num${main ? ' main' : ''}${wet ? ' wet' : ''}` }, opts.fmtNum(m.value));
    svg.append(num);
    const name = el('text', { x: labelX, y: m.y - 10, class: `gauge-name${wet ? ' wet' : ''}` }, wet ? `${m.name}${opts.sep}${opts.clearedLabel}` : (m.note ? `${m.name}${opts.sep}${m.note}` : m.name));
    svg.append(name);
    // Place the name right after the number once the number has a width.
    name.dataset.after = '1';
    name._num = num;
    name._short = m.name;
  }

  // Your level
  svg.append(el('text', { x: labelX, y: surface - 18, class: 'gauge-you' }, opts.youLabel));
  const scoreText = el('text', { x: labelX, y: surface + (small ? 62 : 78), class: 'gauge-score' }, opts.fmtNum(opts.score));
  svg.append(scoreText);

  // Buoy
  const bx = W - (small ? 92 : 130);
  const buoyWrap = el('g', { class: 'gauge-rise', style: `--rise:${Math.round(H - surface + 20)}px` });
  const buoy = el('g', { transform: `translate(${bx} ${surface - 4})` });
  const bob = el('g', { class: 'gauge-bob' });
  bob.append(
    el('path', { d: 'M-20 0 h40 l-6 16 h-28z', class: 'buoy-body' }),
    el('rect', { x: -3.5, y: -26, width: 7, height: 26, rx: 3, class: 'buoy-pole' }),
    el('circle', { cx: 0, cy: -30, r: 6, class: 'buoy-light' }),
  );
  buoy.append(bob);
  buoyWrap.append(buoy);
  svg.append(buoyWrap);

  // Gap bracket from the surface up to the next cut-off
  if (above) {
    const gx = W - (small ? 30 : 44);
    const y1 = above.y + 6;
    const y2 = surface - 10;
    if (y2 - y1 > 20) {
      svg.append(el('path', { d: `M${gx} ${y1} V${y2} M${gx - 8} ${y1} H${gx + 8}`, class: 'gauge-gap' }));
      const label = opts.gapLabel(above.value - opts.score);
      const pw = 22 + label.length * (small ? 9 : 10);
      const py = Math.max(y1 + 4, (y1 + y2) / 2 - 16);
      svg.append(el('rect', { x: Math.min(W - pw - 6, gx - pw / 2), y: py, width: pw, height: 32, rx: 16, class: 'gauge-pill' }));
      svg.append(el('text', { x: Math.min(W - pw / 2 - 6, gx), y: py + 22, 'text-anchor': 'middle', class: 'gauge-pill-text' }, label));
    }
  }

  host.append(svg);
  svg.querySelectorAll('[data-after]').forEach((n) => {
    const box = n._num.getBBox();
    const x = box.x + box.width + 10;
    n.setAttribute('x', x);
    // Narrow screens: drop the note first, then shorten the name, so a label never runs off the edge.
    const room = W - 8 - x;
    if (n.getComputedTextLength() > room) n.textContent = n._short;
    if (n.getComputedTextLength() > room) {
      let txt = n._short;
      while (txt.length > 1 && n.getComputedTextLength() > room) {
        txt = txt.slice(0, -1);
        n.textContent = `${txt.trimEnd()}…`;
      }
      const full = el('title');
      full.textContent = n._short;
      n.append(full);
    }
  });
  if (opts.animate) {
    svg.classList.add('animate');
    countUp(scoreText, lo, opts.score, opts.fmtNum, 1200);
  }
}
