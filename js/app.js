import { t, setLang, getLang } from './i18n.js';
import { scoreCRS, scoreOWP, parseNoc, crsAgePoints, EDU_LEVELS, OWP_EDU, OWP_REGIONS } from './scoring.js';
import { OWP_DRAWS, SOURCES, DATA_UPDATED } from './data.js';
import { EE_HISTORY, EE_HISTORY_LATEST } from './ee-history.js';
import { DEFAULTS, sanitize } from './state.js';
import { drawTrend } from './chart.js';
import { drawGauge } from './gauge.js';
import { countUp } from './motion.js';
import { LOCALE, pagePath, pageMeta, pageUrl, parsePath, META } from './seo.js';

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

const STORE = 'prroad.state.v1';

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || '{}');
    return { crs: sanitize('crs', raw.crs), owp: sanitize('owp', raw.owp) };
  } catch {
    return structuredClone(DEFAULTS);
  }
}
const state = load();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* ignore */ } };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Intl formatters are costly to build, so make each one once per language.
const NUM_FMT = { zh: new Intl.NumberFormat('zh-CN'), en: new Intl.NumberFormat('en-CA') };
const DATE_EN = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
const SHORT_EN = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: '2-digit' });
const fmt = (n) => (getLang() === 'zh' ? NUM_FMT.zh : NUM_FMT.en).format(Number(n));
const fmtDate = (iso) => {
  const d = new Date(iso + 'T12:00:00');
  return getLang() === 'zh'
    ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
    : DATE_EN.format(d);
};

const CLB_OPTIONS = () => [
  { v: 3, label: t('clbBelow4') }, ...[4, 5, 6, 7, 8, 9].map((n) => ({ v: n, label: String(n) })), { v: 10, label: '10+' },
];
const YEARS_OPTIONS = () => [
  { v: 0, label: t('lessThanYear') },
  ...[1, 2, 3, 4].map((n) => ({ v: n, label: `${n} ${t('years')}` })),
  { v: 5, label: `5 ${t('yearsPlus')}` },
];
const opts = (values, prefix) => () => values.map((v) => ({ v, label: t(prefix + v) }));

/* ------------------------------------------------------------------ */
/* Calculator definitions                                              */
/* ------------------------------------------------------------------ */

function crsInput(s, firstIsFrench) {
  const english = s.hasEnglish ? s.englishClb : null;
  const french = s.hasFrench ? s.frenchClb : null;
  const first = (firstIsFrench ? french : english) || [0, 0, 0, 0];
  const second = firstIsFrench ? english : french;
  return {
    hasSpouse: s.hasSpouse, age: s.age, education: s.education,
    firstLang: first, secondLang: second,
    canadianWorkYears: s.canadianWorkYears, highWageExp: s.highWageExp, jobOffer: s.jobOffer,
    foreignWorkYears: s.foreignWorkYears, certificateOfQualification: s.certificateOfQualification,
    spouse: { education: s.spouseEducation, lang: s.spouseLang, canadianWorkYears: s.spouseWork },
    sibling: s.sibling, englishClb: english, frenchNclc: french,
    canadianEducation: s.canadianEducation, pnp: s.pnp,
  };
}

// With both English and French results, use whichever language as first official language gives the higher score.
// firstLangIs records which language ended up as first official language ('en', 'fr' or null).
function computeCrs(s) {
  if (s.hasEnglish && !s.hasFrench) return { ...scoreCRS(crsInput(s, false)), firstLangIs: 'en' };
  if (s.hasFrench && !s.hasEnglish) return { ...scoreCRS(crsInput(s, true)), firstLangIs: 'fr' };
  if (!s.hasEnglish && !s.hasFrench) return { ...scoreCRS(crsInput(s, false)), firstLangIs: null };
  const en = scoreCRS(crsInput(s, false));
  const fr = scoreCRS(crsInput(s, true));
  return fr.total > en.total ? { ...fr, firstLangIs: 'fr' } : { ...en, firstLangIs: 'en' };
}

// Notes shown under breakdown rows of the CRS calculator.
function crsNotes(s, result) {
  if (!('firstLangIs' in result)) return {};
  const notes = { labels: {}, text: {} };
  const name = (l) => t('langUsed').replace('{lang}', t(l === 'fr' ? 'langFr' : 'langEn'));
  if (result.firstLangIs) {
    notes.labels.firstLang = name(result.firstLangIs);
    if (s.hasEnglish && s.hasFrench) notes.labels.secondLang = name(result.firstLangIs === 'fr' ? 'en' : 'fr');
  }
  const frPts = result.sections.find((x) => x.key === 'additional').items.find((x) => x.key === 'french').points;
  const status = frPts >= 50 ? 'french50' : frPts >= 25 ? (s.hasEnglish ? 'french25Low' : 'french25None') : s.hasFrench ? 'french0Low' : 'french0None';
  notes.text.french = [t(status), t('frenchRule')];
  return notes;
}

// Self-employed physicians (NOC 31100, 31101, 31102) are always TEER 1, category 3.
function owpInput(s) {
  return {
    ...s,
    ...(s.physician ? { teer: 1, category: 3 } : {}),
    englishClb: s.englishClb === 'none' ? null : Number(s.englishClb),
    frenchClb: s.frenchClb === 'none' ? null : Number(s.frenchClb),
  };
}

const CALCS = {
  crs: {
    titleKey: 'crsTitle',
    max: 1200,
    sections: [
      {
        title: 'secBasic', fields: [
          { id: 'hasSpouse', type: 'switch', label: 'hasSpouse', hint: 'hasSpouseHint' },
          { id: 'age', type: 'age', label: 'age', unit: 'ageUnit', min: 16, max: 70 },
          { id: 'education', type: 'select', label: 'education', options: opts(EDU_LEVELS, 'edu_') },
        ],
      },
      {
        title: 'secLanguage', hint: ['clbHint', 'cecLangHint'], fields: [
          { id: 'hasEnglish', type: 'switch', label: 'hasEnglish' },
          { id: 'englishClb', type: 'clb4', label: 'englishScores', visible: (s) => s.hasEnglish },
          { id: 'hasFrench', type: 'switch', label: 'hasFrench', hint: 'langAutoHint' },
          { id: 'frenchClb', type: 'clb4', label: 'frenchScores', visible: (s) => s.hasFrench },
        ],
      },
      {
        title: 'secWork', fields: [
          { id: 'canadianWorkYears', type: 'select', label: 'canadianWorkYears', options: YEARS_OPTIONS, num: true },
          { id: 'highWageExp', type: 'select', label: 'highWageExp', hint: 'highWageExpHint', options: opts(['none', 'x13', 'x15', 'x20'], 'hw_'), visible: (s) => s.canadianWorkYears >= 1 },
          { id: 'jobOffer', type: 'select', label: 'jobOffer', hint: 'jobOfferHint', options: () => [{ v: 'none', label: t('jo_none') }, ...['x13', 'x15', 'x20'].map((v) => ({ v, label: t('hw_' + v) }))] },
          { id: 'foreignWorkYears', type: 'select', label: 'foreignWorkYears', options: () => [{ v: 0, label: t('fw_0') }, { v: 1, label: t('fw_1') }, { v: 3, label: t('fw_3') }], num: true },
          { id: 'certificateOfQualification', type: 'switch', label: 'certificate' },
        ],
      },
      {
        title: 'secSpouse', visible: (s) => s.hasSpouse, fields: [
          { id: 'spouseEducation', type: 'select', label: 'spouseEducation', options: opts(EDU_LEVELS, 'edu_') },
          { id: 'spouseLang', type: 'clb4', label: 'spouseLang' },
          { id: 'spouseWork', type: 'select', label: 'spouseWork', options: YEARS_OPTIONS, num: true },
        ],
      },
      {
        title: 'secAdditional', fields: [
          { id: 'sibling', type: 'switch', label: 'sibling', hint: 'siblingHint' },
          { id: 'canadianEducation', type: 'select', label: 'canadianEducation', options: opts(['none', 'short', 'long'], 'ce_') },
          { id: 'pnp', type: 'switch', label: 'pnp' },
        ],
      },
    ],
    compute: computeCrs,
    extras: renderCrsExtras,
  },
  owp: {
    titleKey: 'owpTitle',
    max: 132,
    sections: [
      {
        title: 'secOffer', fields: [
          { id: 'physician', type: 'switch', label: 'physician', hint: 'physicianHint' },
          { id: 'noc', type: 'noc', label: 'noc', hint: 'nocHint', visible: (s) => !s.physician },
          { id: 'teer', type: 'select', label: 'teer', options: () => [0, 1, 2, 3, 4, 5].map((v) => ({ v, label: `TEER ${v}` })), num: true, visible: (s) => !s.physician },
          { id: 'category', type: 'select', label: 'category', options: () => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => ({ v, label: t('cat' + v) })), num: true, visible: (s) => !s.physician },
          { id: 'wage', type: 'number', label: 'wage', unit: '$/h', min: 0, max: 500, step: 0.01, visible: (s) => !s.physician },
          { id: 'region', type: 'select', label: 'region', options: opts(OWP_REGIONS, 'reg_') },
        ],
      },
      {
        title: 'secOntarioWork', fields: [
          { id: 'monthsInPosition', type: 'number', label: (s) => (s.physician ? 'monthsInPractice' : 'monthsInPosition'), unit: 'months', min: 0, max: 600 },
          { id: 'monthsInOntario', type: 'number', label: 'monthsInOntario', hint: 'monthsInOntarioHint', unit: 'months', min: 0, max: 600, visible: (s) => !s.physician && Number(s.monthsInPosition) < 6 },
          { id: 'earnings', type: 'number', label: 'earnings', unit: '$', min: 0, max: 10000000, step: 1000 },
          { id: 'status', type: 'segmented', label: 'status', options: opts(['work', 'study', 'none'], 'st_') },
        ],
      },
      {
        title: 'secOwpEdu', fields: [
          { id: 'education', type: 'select', label: 'owpEducation', options: opts(OWP_EDU, 'oe_') },
          { id: 'canadianCredentials', type: 'segmented', label: 'canadianCredentials', hint: 'credHint', options: () => [{ v: 0, label: '0' }, { v: 1, label: '1' }, { v: 2, label: t('cred2') }], num: true },
        ],
      },
      {
        title: 'secOwpLang', hint: 'owpLangHint', fields: [
          { id: 'englishClb', type: 'select', label: 'englishClb', options: () => [{ v: 'none', label: t('noTest') }, ...CLB_OPTIONS()] },
          { id: 'frenchClb', type: 'select', label: 'frenchClb', options: () => [{ v: 'none', label: t('noTest') }, ...CLB_OPTIONS()] },
        ],
      },
    ],
    compute: (s) => scoreOWP(owpInput(s)),
    extras: renderOwpExtras,
  },
};

// Breakdown labels that differ from the field labels.
const ITEM_LABEL = {
  pnp: 'pnpLabel', french: 'frenchBonus', owpEducation: 'owpEducationSec', wage: 'wageLabel', earnings: 'earningsLabel',
  status: 'statusLabel', region: 'regionLabel', category: 'category', teer: 'teer',
};
const SECTION_LABEL = { owpEducation: 'owpEducationSec' };

/* ------------------------------------------------------------------ */
/* Rendering: fields                                                   */
/* ------------------------------------------------------------------ */

const labelOf = (f, s) => t(typeof f.label === 'function' ? f.label(s) : f.label);

function renderField(f, s) {
  const v = s[f.id];
  const hint = f.hint ? `<div class="row-hint">${esc(t(f.hint))}</div>` : '';
  const head = `<div class="row-text"><div class="row-label">${esc(labelOf(f, s))}</div>${hint}</div>`;
  const attrs = `data-field="${f.id}" data-row="${f.id}"`;

  switch (f.type) {
    case 'switch':
      return `<label class="row row-switch" data-row="${f.id}">${head}
        <input type="checkbox" class="switch" data-field="${f.id}" ${v ? 'checked' : ''} role="switch"></label>`;
    case 'select': {
      const options = f.options().map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
      const current = f.options().find((o) => String(o.v) === String(v));
      return `<label class="row row-select" data-row="${f.id}">${head}
        <span class="row-value"><span class="row-value-text">${esc(current ? current.label : '')}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></span>
        <select data-field="${f.id}" ${f.num ? 'data-num' : ''} aria-label="${esc(labelOf(f, s))}">${options}</select></label>`;
    }
    case 'segmented': {
      const buttons = f.options().map((o) => `<button type="button" class="seg ${String(o.v) === String(v) ? 'on' : ''}"
        data-seg="${f.id}" data-value="${esc(o.v)}" ${f.num ? 'data-num' : ''} aria-pressed="${String(o.v) === String(v)}">${esc(o.label)}</button>`).join('');
      return `<div class="row row-stack" data-row="${f.id}">${head}<div class="segmented" role="group">${buttons}</div></div>`;
    }
    case 'number':
      return `<label class="row row-number" data-row="${f.id}"><div class="row-text"><div class="row-label">${esc(labelOf(f, s))}</div>${hint}
        <div class="row-error" id="err-${f.id}" hidden>${esc(t('numRange').replace('{min}', fmt(f.min)).replace('{max}', fmt(f.max)))}</div></div>
        <span class="num-wrap"><input type="number" inputmode="decimal" ${attrs} value="${esc(v)}" min="${f.min}" max="${f.max}" step="${f.step || 1}" aria-describedby="err-${f.id}">
        <span class="unit">${esc(t(f.unit))}</span></span></label>`;
    case 'age': {
      // Desktop: round − / + stepper. Phone (under 768px): the same number on top, a snapping ruler below.
      // Both edit one value; the number itself can always be typed.
      const ticks = [];
      for (let a = f.min; a <= f.max; a++) {
        ticks.push(`<span class="age-tick${a % 5 === 0 ? ' five' : ''}${crsAgePoints(a, false) ? ' pts' : ''}" data-age-tick="${a}"><b>${a}</b><i></i></span>`);
      }
      const minus = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>';
      const plus = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12"/></svg>';
      return `<div class="row row-age" data-row="${f.id}" data-age="${f.id}" data-min="${f.min}" data-max="${f.max}">
        <div class="row-text"><div class="row-label" id="lbl-${f.id}">${esc(labelOf(f, s))}</div>
          <div class="row-hint"><span class="chip ok age-pts" data-age-pts></span></div>
          <div class="row-error" id="err-${f.id}" hidden>${esc(t('numRange').replace('{min}', fmt(f.min)).replace('{max}', fmt(f.max)))}</div></div>
        <div class="age-stepper" role="group" aria-labelledby="lbl-${f.id}">
          <button type="button" class="age-btn" data-age-step="-1" aria-label="${esc(t('ageMinus'))}">${minus}</button>
          <label class="age-value"><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" class="age-input" data-age-input
            role="spinbutton" aria-labelledby="lbl-${f.id}" aria-describedby="err-${f.id}" aria-valuemin="${f.min}" aria-valuemax="${f.max}" value="${esc(v)}">
            <span class="unit">${esc(t(f.unit))}</span></label>
          <button type="button" class="age-btn" data-age-step="1" aria-label="${esc(t('agePlus'))}">${plus}</button>
        </div>
        <div class="age-ruler-box">
          <div class="age-ruler" tabindex="0" role="slider" aria-labelledby="lbl-${f.id}" aria-valuemin="${f.min}" aria-valuemax="${f.max}" data-age-ruler>${ticks.join('')}</div>
          <span class="age-ruler-mark" aria-hidden="true"></span>
        </div>
      </div>`;
    }
    case 'noc':
      return `<label class="row row-number" data-row="${f.id}">${head}
        <span class="num-wrap"><input type="text" inputmode="numeric" maxlength="5" placeholder="21232" ${attrs} value="${esc(v)}"></span></label>`;
    case 'clb4': {
      const abilities = ['reading', 'writing', 'speaking', 'listening'];
      const cells = abilities.map((a, i) => {
        const o = CLB_OPTIONS().map((c) => `<option value="${c.v}" ${Number(v[i]) === c.v ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
        return `<label class="clb-cell"><span>${esc(t(a))}</span><select data-clb="${f.id}" data-idx="${i}">${o}</select></label>`;
      }).join('');
      return `<div class="row row-stack" data-row="${f.id}">${head}<div class="clb-grid">${cells}</div></div>`;
    }
    default:
      return '';
  }
}

function renderSections(def, s) {
  return def.sections.map((sec, i) => `
    <section class="group" data-section="${i}">
      <h2 class="group-title">${esc(t(sec.title))}</h2>
      ${[].concat(sec.hint || []).map((h) => `<p class="group-hint">${esc(t(h))}</p>`).join('')}
      <div class="card list">${sec.fields.map((f) => renderField(f, s)).join('')}</div>
    </section>`).join('');
}

function applyVisibility(def, s) {
  def.sections.forEach((sec, i) => {
    const el = document.querySelector(`[data-section="${i}"]`);
    if (el) el.hidden = sec.visible ? !sec.visible(s) : false;
    sec.fields.forEach((f) => {
      const row = document.querySelector(`[data-row="${f.id}"]`);
      if (!row) return;
      row.hidden = f.visible ? !f.visible(s) : false;
      if (typeof f.label === 'function') $('.row-label', row).textContent = labelOf(f, s);
    });
  });
}

/* ------------------------------------------------------------------ */
/* Rendering: results                                                  */
/* ------------------------------------------------------------------ */

function bar(points, max) {
  const pct = max ? Math.min(100, Math.round((points / max) * 100)) : 0;
  return `<div class="bar"><span style="width:${pct}%"></span></div>`;
}

function renderBreakdown(result, notes = {}) {
  const labels = notes.labels || {};
  const text = notes.text || {};
  return result.sections.filter((sec) => sec.max > 0).map((sec) => `
    <div class="card bd-card">
      <div class="bd-head"><span>${esc(t(SECTION_LABEL[sec.key] || sec.key))}</span>
        <span class="bd-score">${fmt(sec.points)}<small> / ${fmt(sec.max)}</small></span></div>
      ${sec.items.map((it) => `
        <div class="bd-row">
          <div class="bd-row-top"><span>${esc(t(ITEM_LABEL[it.key] || it.key))}${labels[it.key] ? esc(labels[it.key]) : ''}</span><span>${fmt(it.points)}<small> / ${fmt(it.max)}</small></span></div>
          ${bar(it.points, it.max)}
          ${text[it.key] ? `<div class="bd-note">${text[it.key].map((x, i) => `<p${i ? ' class="muted"' : ''}>${esc(x)}</p>`).join('')}</div>` : ''}
        </div>`).join('')}
    </div>`).join('');
}

function compareChip(score, cutoff) {
  const diff = score - cutoff;
  return diff >= 0
    ? `<span class="chip ok">${esc(t('above'))} ${fmt(diff)}</span>`
    : `<span class="chip no">${esc(t('below'))} ${fmt(-diff)}</span>`;
}
const mutedChip = (key) => `<span class="chip muted">${esc(t(key))}</span>`;

// EE draws open to everyone in the pool (or to every nominee); all others need the category's own criteria.
const EE_OPEN_TYPES = new Set(['cec', 'pnp', 'fsw', 'general']);

function eeChip(type, s, result) {
  const cutoff = EE_LATEST_BY_TYPE[type].crs;
  if (type === 'pnp') return compareChip(s.pnp ? result.total : result.totalWithPnp, cutoff);
  if (EE_OPEN_TYPES.has(type)) return compareChip(result.total, cutoff);
  if (type === 'french') {
    const ok = s.hasFrench && Math.min(...s.frenchClb.map(Number)) >= 7;
    return ok ? compareChip(result.total, cutoff) : mutedChip('notEligible');
  }
  return compareChip(result.total, cutoff) + mutedChip('needsCategory');
}

// Healthcare OWP draws listed category-3 NOCs plus 41301 and 44101.
function owpChip(d, s, result) {
  const teer = s.physician ? 1 : Number(s.teer);
  const category = s.physician ? 3 : Number(s.category);
  const teerOk = d.teer === '0-3' ? teer <= 3 : teer >= 4;
  const frOk = d.type !== 'francophone' || (s.frenchClb !== 'none' && Number(s.frenchClb) >= 6);
  const healthOk = d.type !== 'healthcare' || category === 3 || ['41301', '44101'].includes(String(s.noc));
  if (!teerOk || !frOk || !healthOk) return mutedChip('notEligible');
  return compareChip(result.total, d.score);
}

/* ---------- Draw history (expandable rows with a trend chart) ---------- */

const RANGES = [30, 90, 182, 365];
const openDraws = new Set();
const drawRange = new Map();

// Latest EE draw of each type, newest first.
const EE_LATEST = Object.entries(EE_HISTORY)
  .map(([type, list]) => ({ type, ...list[list.length - 1] }))
  .sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n);
const EE_LATEST_BY_TYPE = Object.fromEntries(EE_LATEST.map((d) => [d.type, d]));

// Charts and "data updated" run to the newest date we hold, so draws added by
// scripts/update-ee-history.mjs show up even if DATA_UPDATED was not bumped.
const DATA_TO = [DATA_UPDATED, EE_HISTORY_LATEST].sort().at(-1);

function history(key) {
  const [src, type, teer] = key.split(':');
  if (src === 'ee') return (EE_HISTORY[type] || []).map((d) => ({ date: d.date, value: d.crs, size: d.size }));
  return OWP_DRAWS.filter((d) => d.type === type && d.teer === teer)
    .map((d) => ({ date: d.date, value: d.score, size: d.size }))
    .sort((x, y) => x.date.localeCompare(y.date));
}

const addDays = (iso, days) => new Date(Date.parse(iso + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const fmtShort = (iso) => {
  const d = new Date(iso + 'T12:00:00');
  return getLang() === 'zh' ? `${d.getFullYear() % 100}年${d.getMonth() + 1}月${d.getDate()}日`
    : SHORT_EN.format(d);
};

function drawItem(key, title, latest, chip = '') {
  const open = openDraws.has(key);
  return `
    <details class="draw" data-draw="${esc(key)}" ${open ? 'open' : ''}>
      <summary class="draw-row">
        <div><div class="draw-name">${esc(title)}</div><div class="draw-meta"><span class="nw">${esc(fmtDate(latest.date))}</span> · <span class="nw">${fmt(latest.size)} ${esc(t('people'))}</span></div></div>
        <div class="draw-right"><div class="draw-score">${fmt(latest.value)}</div>${chip}</div>
        <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
      </summary>
      <div class="trend" data-trend="${esc(key)}"></div>
    </details>`;
}

function fillTrend(panel, animate = false) {
  const key = panel.dataset.trend;
  const days = drawRange.get(key) || 90;
  const all = history(key);
  const to = DATA_TO;
  const from = addDays(to, -days);
  const pts = all.filter((p) => p.date >= from && p.date <= to);
  panel.textContent = '';

  const seg = document.createElement('div');
  seg.className = 'segmented small';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', t('range'));
  for (const d of RANGES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg' + (d === days ? ' on' : '');
    b.dataset.range = String(d);
    b.setAttribute('aria-pressed', String(d === days));
    b.textContent = t('range' + d);
    seg.append(b);
  }
  panel.append(seg);

  if (!pts.length) {
    const p = document.createElement('p');
    p.className = 'muted small trend-empty';
    const last = all[all.length - 1];
    p.textContent = last ? `${t('noDrawsInRange')} ${fmtDate(last.date)}` : t('noDrawsInRange');
    panel.append(p);
  } else {
    const host = document.createElement('div');
    host.className = 'trend-host';
    panel.append(host);
    const mine = key.startsWith('ee') ? computeCrs(state.crs).total : CALCS.owp.compute(state.owp).total;
    if (pts.length === 1) {
      const p0 = pts[0];
      host.className = 'trend-single';
      host.innerHTML = `<b>${fmt(p0.value)}</b><span><span class="nw">${esc(fmtDate(p0.date))}</span> · <span class="nw">${fmt(p0.size)} ${esc(t('people'))}</span><br>${esc(t('onlyOneDraw'))}</span>`;
    } else drawTrend(host, pts, {
      from, to, fmtDate, fmtShort, fmtNum: fmt, animate,
      mark: { value: mine, label: `${t('yourScore')} ${fmt(mine)}` },
      scoreLabel: t('pointsShort'), sizeLabel: t('people'),
      ariaLabel: `${t('trendAria')} ${pts.map((p) => `${fmtDate(p.date)} ${p.value}`).join('; ')}`,
    });

    // Table view: every value reachable without hovering
    const det = document.createElement('details');
    det.className = 'trend-table';
    const sum = document.createElement('summary');
    sum.textContent = `${t('showData')} (${pts.length})`;
    det.append(sum);
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    for (const h of [t('date'), t('cutoff'), t('invited')]) {
      const th = document.createElement('th');
      th.textContent = h;
      head.append(th);
    }
    const body = table.createTBody();
    for (const p of [...pts].reverse()) {
      const r = body.insertRow();
      r.insertCell().textContent = fmtDate(p.date);
      r.insertCell().textContent = fmt(p.value);
      r.insertCell().textContent = fmt(p.size);
    }
    det.append(table);
    panel.append(det);
  }
  const src = document.createElement('p');
  src.className = 'muted small trend-src';
  src.textContent = `${t(key.startsWith('ee') ? 'srcEeRounds' : 'srcOinpItas')} · ${t('dataUpdated')} ${fmtDate(DATA_TO)}`;
  panel.append(src);
}

function fillOpenTrends(root = document) {
  root.querySelectorAll('details.draw[open] .trend').forEach(fillTrend);
}

function renderCrsExtras(result, s) {
  const pnpCard = s.pnp
    ? `<p class="muted">${esc(t('pnpAlready'))}</p>`
    : `<p>${esc(t('pnpProjectionText'))}</p><div class="big-num accent">${fmt(result.totalWithPnp)}</div>`;
  // CEC goes first; the other draw types keep their newest-first order.
  const eeOrder = [...EE_LATEST.filter((d) => d.type === 'cec'), ...EE_LATEST.filter((d) => d.type !== 'cec')];
  const draws = eeOrder.map((d) => drawItem(`ee:${d.type}`, t('draw_' + d.type), { date: d.date, size: d.size, value: d.crs },
    eeChip(d.type, s, result))).join('');
  return `
    <h3 class="sub-title">${esc(t('pnpProjection'))}</h3>
    <div class="card pad">${pnpCard}<p class="muted small">${esc(t('owpNotEe'))}</p></div>
    <h3 class="sub-title">${esc(t('eeDraws'))}</h3>
    <p class="muted small note">${esc(t('tapForTrend'))}</p>
    <div class="card list">${draws}</div>
    <p class="muted small note">${esc(t('categoryDrawNote'))}${s.hasFrench && Math.min(...s.frenchClb.map(Number)) >= 7 ? '' : ' ' + esc(t('frenchNotEligible'))}</p>`;
}

function renderOwpExtras(result, s) {
  const draws = OWP_DRAWS.map((d) => drawItem(`owp:${d.type}:${d.teer}`, `${t('draw_' + d.type)} · TEER ${d.teer}`,
    { date: d.date, size: d.size, value: d.score }, owpChip(d, s, result))).join('');
  return `
    <h3 class="sub-title">${esc(t('owpDraws'))}</h3>
    <p class="muted small note">${esc(t('tapForTrend'))} ${esc(t('owpHistoryNote'))}</p>
    <div class="card list">${draws}</div>
    <p class="muted small note">${esc(t('owpDrawNote'))}</p>`;
}

// The cut-off each calculator's water level is measured against.
function refCut(key) {
  return key === 'crs'
    ? (EE_LATEST_BY_TYPE.cec && { name: 'CEC', cut: EE_LATEST_BY_TYPE.cec.crs })
    : { name: `OWP ${t('draw_general')}`, cut: OWP_DRAWS.find((d) => d.type === 'general').score };
}
// Water level as a share of the tank: the cut-off sits at 85%, so passing it overflows the line.
const LINE_LEVEL = 0.85;
function waterLevel(score, ref) {
  if (!ref) return 0.5;
  return 0.1 + (LINE_LEVEL - 0.1) * Math.min(Math.max(score, 0) / ref.cut, 1.07);
}
function gapText(score, ref) {
  const diff = score - ref.cut;
  return t(diff >= 0 ? 'aboveTo' : 'gapTo').replace('{name}', ref.name).replace('{cut}', fmt(ref.cut)).replace('{n}', fmt(Math.abs(diff)));
}
const WAVE_CURVE = 'M0 12 C50 2 50 2 100 12 S150 22 200 12 C250 2 250 2 300 12 S350 22 400 12 C450 2 450 2 500 12 S550 22 600 12 C650 2 650 2 700 12 S750 22 800 12';
const WAVE_PATH = WAVE_CURVE + ' V24 H0z';

function renderResult(def, s) {
  const result = def.compute(s);
  const key = def === CALCS.crs ? 'crs' : 'owp';
  const ref = refCut(key);
  return {
    result,
    html: `
      <div class="card result-hero tank tank-${key}" style="--level:${waterLevel(result.total, ref).toFixed(3)}">
        <div class="tank-water" aria-hidden="true">
          <svg class="tank-wave" viewBox="0 0 800 24" preserveAspectRatio="none"><path class="wave-fill" d="${WAVE_PATH}"/><path class="wave-foam" d="${WAVE_CURVE}"/></svg>
        </div>
        ${ref ? `<div class="tank-line" style="bottom:${LINE_LEVEL * 100}%" aria-hidden="true"><span>${esc(ref.name)} ${fmt(ref.cut)}</span></div>` : ''}
        <div class="tank-text">
          <div class="muted">${esc(t('yourScore'))}</div>
          <div class="big-num"><span class="result-total">${fmt(result.total)}</span><small> / ${fmt(def.max)}</small></div>
          ${ref ? `<div class="tank-gap">${esc(gapText(result.total, ref))}</div>` : ''}
        </div>
      </div>
      <h3 class="sub-title">${esc(t('breakdown'))}</h3>
      ${renderBreakdown(result, crsNotes(s, result))}
      ${def.extras(result, s)}`,
  };
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

let currentRoute = '';

function heroHtml(title, sub) {
  return `<div class="hero" id="hero"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
}

function footerHtml() {
  return `
    <footer class="foot">
      <p>${esc(t('disclaimer'))}</p>
      <p class="sources-title">${esc(t('sources'))}</p>
      <ul>${SOURCES.map((src) => `<li><a href="${src.url}" target="_blank" rel="noopener">${esc(t(src.key))}</a></li>`).join('')}</ul>
      <p>${esc(t('dataUpdated'))} ${esc(fmtDate(DATA_TO))}</p>
      <p>${otherLangLink()}</p>
    </footer>`;
}

// Cut-offs shown on the home gauge, most useful first.
function gaugeCutoffs() {
  const picks = [];
  const add = (type, note) => {
    const d = EE_LATEST_BY_TYPE[type];
    if (d && !picks.some((p) => p.type === type)) picks.push({ type, value: d.crs, name: t('draw_' + type), note });
  };
  add('cec');
  add('pnp', t('pnpIncl'));
  EE_LATEST.slice(0, 6).forEach((d) => { if (d.size >= 100) add(d.type); });
  return picks;
}

function fillGauge(animate) {
  const host = $('#gauge');
  if (!host) return;
  const score = computeCrs(state.crs).total;
  const cutoffs = gaugeCutoffs();
  drawGauge(host, {
    score, cutoffs, animate, fmtNum: fmt,
    youLabel: t('gaugeYou'), clearedLabel: t('gaugeCleared'), sep: t('gaugeSep'),
    gapLabel: (n) => t('gapShort').replace('{n}', fmt(n)),
    ariaLabel: `${t('gaugeAria').replace('{score}', fmt(score))} ${cutoffs.map((c) => `${c.name} ${c.value}`).join('; ')}`,
  });
}

function renderHome() {
  const owpLast = OWP_DRAWS.find((d) => d.type === 'general');
  const homeRows = ['cec', 'researchers', 'pnp'].map((type) => {
    const d = EE_LATEST.find((x) => x.type === type);
    return d ? drawItem(`ee:${type}`, `EE · ${t('draw_' + type)}`, { date: d.date, size: d.size, value: d.crs }) : '';
  }).join('') + drawItem('owp:general:0-3', `OINP OWP · ${t('draw_general')}`, { date: owpLast.date, size: owpLast.size, value: owpLast.score });
  const markCard = (name, d, value) => `
    <div class="mark"><p>${esc(name)}</p><b>${fmt(value)}</b><small><span class="nw">${esc(fmtDate(d.date))}</span> · <span class="nw">${fmt(d.size)} ${esc(t('people'))}</span></small></div>`;
  const cec = EE_LATEST_BY_TYPE.cec;
  const pnp = EE_LATEST_BY_TYPE.pnp;
  $('#app').innerHTML = `
    <section class="home-hero">
      <div class="home-copy">
        <h1 id="hero"><span>${esc(t('heroLine1'))}</span><span>${esc(t('heroLine2'))}</span></h1>
        <p class="lede">${esc(t('heroLede'))}</p>
        <div class="cta-row">
          <a class="btn btn-buoy" href="${navHref('crs')}" data-nav="crs">${esc(t('ctaCrs'))}</a>
          <a class="btn btn-line" href="${navHref('owp')}" data-nav="owp">${esc(t('ctaOwp'))}</a>
        </div>
        <div class="marks">
          ${cec ? markCard(t('draw_cec'), cec, cec.crs) : ''}
          ${pnp ? markCard(t('draw_pnp'), pnp, pnp.crs) : ''}
          ${markCard(`OWP ${t('draw_general')}`, owpLast, owpLast.score)}
        </div>
      </div>
      <figure class="gauge-panel">
        <div class="gauge" id="gauge"></div>
        <figcaption>${esc(t('gaugeHint'))}</figcaption>
      </figure>
    </section>
    <div class="page">
      <h2 class="group-title">${esc(t('choose'))}</h2>
      <div class="tiles">
        <a class="card tile" href="${navHref('crs')}" data-nav="crs">
          <span class="tile-badge">${esc(t('crsShort'))}</span>
          <span class="tile-title">${esc(t('crsTitle'))}</span>
          <span class="tile-desc">${esc(t('crsDesc'))}</span>
        </a>
        <a class="card tile tile-alt" href="${navHref('owp')}" data-nav="owp">
          <span class="tile-badge">${esc(t('owpShort'))}</span>
          <span class="tile-title">${esc(t('owpTitle'))}</span>
          <span class="tile-desc">${esc(t('owpDesc'))}</span>
        </a>
      </div>
      <h2 class="group-title">${esc(t('latestCutoffs'))}</h2>
      <p class="muted small note">${esc(t('tapForTrend'))}</p>
      <div class="card list">${homeRows}</div>
      <h2 class="group-title">${esc(t('policyNews'))}</h2>
      <div class="card list news">
        <div class="news-row">${esc(t('news0'))}</div>
        <div class="news-row">${esc(t('news1'))}</div>
        <div class="news-row">${esc(t('news2'))}</div>
        <div class="news-row">${esc(t('news3'))}</div>
      </div>
      ${footerHtml()}
    </div>`;
  $('#scorebar').hidden = true;
  fillGauge(true);
  fillOpenTrends();
}

function renderCalc(key) {
  const def = CALCS[key];
  const s = state[key];
  $('#app').innerHTML = `
    <div class="page calc">
      <div class="calc-main">
        <form class="calc-form" id="calcForm">
          ${heroHtml(t(def.titleKey), '')}
          ${renderSections(def, s)}
          <div class="reset-wrap"><button type="button" class="text-btn" id="resetBtn">${esc(t('reset'))}</button></div>
        </form>
        ${footerHtml()}
      </div>
      <aside class="calc-result" id="resultPanel" aria-live="polite"></aside>
    </div>`;
  // Enter in a field must not submit (and reload) the page. Kept out of the markup so the CSP needs no inline handlers.
  $('#calcForm').addEventListener('submit', (e) => e.preventDefault());
  applyVisibility(def, s);
  initAgeControls(key);
  updateResults(key);
  $('#scorebar').hidden = false;
}

function updateResults(key) {
  const def = CALCS[key];
  const { result, html } = renderResult(def, state[key]);
  const ref = refCut(key);
  const level = waterLevel(result.total, ref);
  const prev = lastTotals[key] ?? result.total;
  // First paint of a calculator: the water rises from the bottom once.
  const prevLevel = lastLevels[key] ?? 0.04;
  lastTotals[key] = result.total;
  lastLevels[key] = level;

  // Side panel: the water card sits above its own scroll box, so the breakdown never slides under it.
  const panel = $('#resultPanel');
  const keep = panel.querySelector('.result-scroll')?.scrollTop ?? 0;
  panel.innerHTML = `<div class="result-scroll">${html}</div>`;
  const scroller = panel.querySelector('.result-scroll');
  const hero = scroller.querySelector('.result-hero');
  if (hero) panel.prepend(hero);
  scroller.scrollTop = keep;
  $('#resultPanel').classList.toggle('owp', key === 'owp');
  $('#sheetBody').classList.toggle('owp', key === 'owp');
  fillOpenTrends($('#resultPanel'));
  if ($('#sheet').open) { $('#sheetBody').innerHTML = html; fillOpenTrends($('#sheetBody')); }
  // The card is rebuilt on every change, so start it at the old level and let it move to the new one.
  document.querySelectorAll('#resultPanel .tank, #sheetBody .tank').forEach((tank) => {
    tank.style.setProperty('--level', prevLevel.toFixed(3));
    countUp($('.result-total', tank), prev, result.total, fmt, 800);
  });
  const bar = $('#scorebar');
  bar.classList.toggle('tank-owp', key === 'owp');
  bar.style.setProperty('--level', prevLevel.toFixed(3));
  void bar.offsetWidth;
  requestAnimationFrame(() => {
    document.querySelectorAll('#resultPanel .tank, #sheetBody .tank').forEach((tank) => tank.style.setProperty('--level', level.toFixed(3)));
    bar.style.setProperty('--level', level.toFixed(3));
  });

  countUp($('#scorebarValue'), prev, result.total, fmt, 800);
  $('#scorebarMax').textContent = ` / ${fmt(def.max)}`;
  const gap = $('#scorebarGap');
  if (ref) gap.textContent = gapText(result.total, ref);
  gap.hidden = !ref;
  // A swell runs across the water whenever the score moves.
  if (prev !== result.total) {
    bar.classList.remove('swell');
    void bar.offsetWidth;
    bar.classList.add('swell');
  }
}
const lastLevels = {};
const lastTotals = {};

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

// Each page has its own URL (/crs/, /en/oinp/ ...; see js/seo.js). The static copies
// of index.html say where the site root is, relative to themselves, in data-root.
// Read it once at start: after history.replaceState the page URL no longer matches the file.
const SITE_ROOT = new URL(document.documentElement.dataset.root || './', location.href);

function pathInfo() {
  const p = location.pathname;
  return parsePath(p.startsWith(SITE_ROOT.pathname) ? p.slice(SITE_ROOT.pathname.length) : '');
}

// Old links use hash routes (#/crs, #/oinp, #/). A hash, when present, wins over the path.
function routeKey() {
  if (location.hash) {
    const h = location.hash.replace(/^#\/?/, '');
    if (h === 'crs') return 'crs';
    if (h === 'oinp') return 'owp';
    return 'home';
  }
  return pathInfo().route;
}

// Root-relative link to a page, so links work on howlongpr.site, GitHub Pages and localhost.
function navHref(key, lang = getLang()) {
  return new URL(pagePath(lang, key), SITE_ROOT).pathname;
}

function otherLangLink() {
  const other = getLang() === 'zh' ? 'en' : 'zh';
  return `<a href="${navHref(routeKey(), other)}" data-lang-nav="${other}" hreflang="${LOCALE[other].hreflang}" lang="${LOCALE[other].html}">${esc(META[getLang()].otherLang)}</a>`;
}

// Show the page's own URL in the address bar (turns #/crs into /crs/, and follows the language).
function syncUrl() {
  const target = navHref(routeKey()) + location.search;
  if (location.pathname + location.search + location.hash !== target) window.history.replaceState(window.history.state, '', target);
}

function navigate(key) {
  const target = navHref(key) + location.search;
  if (location.pathname + location.search + location.hash !== target) window.history.pushState(null, '', target);
  render();
}

function onFieldChange(key, id, value) {
  const s = state[key];
  s[id] = value;
  if (id === 'noc') {
    const parsed = parseNoc(value);
    const input = $('[data-field="noc"]');
    input.classList.toggle('invalid', value !== '' && !parsed);
    if (parsed) {
      s.teer = parsed.teer;
      s.category = parsed.category;
      syncSelect('teer', parsed.teer);
      syncSelect('category', parsed.category);
    }
  }
  save();
  if (id === 'hasSpouse') paintAge(key);
  applyVisibility(CALCS[key], s);
  scheduleResults(key);
}

// Fast typing or dragging can fire several changes in one frame; rebuild the results once per frame.
let resultsFrame = 0;
function scheduleResults(key) {
  if (resultsFrame) return;
  resultsFrame = requestAnimationFrame(() => {
    resultsFrame = 0;
    if (routeKey() === key) updateResults(key);
  });
}

function syncSelect(id, value) {
  const sel = $(`select[data-field="${id}"]`);
  if (!sel) return;
  sel.value = String(value);
  const text = sel.closest('.row').querySelector('.row-value-text');
  if (text) text.textContent = sel.options[sel.selectedIndex]?.text || '';
}

/* ------------------------------------------------------------------ */
/* Age control: desktop stepper + phone ruler                          */
/* ------------------------------------------------------------------ */

const AGE_TICK = 44; // px per year on the ruler; matches .age-tick width
let ageRulerObserver = null;

const ageRow = () => $('[data-age]');

// Paint the age control for the current value. `from` names the part that moved,
// so it is not written back while the person is using it.
function paintAge(key, from) {
  const row = ageRow();
  if (!row) return;
  const s = state[key];
  const id = row.dataset.age;
  const age = s[id];
  const min = Number(row.dataset.min);
  const max = Number(row.dataset.max);
  const pts = crsAgePoints(age, s.hasSpouse);
  const valueText = t('ageValueText').replace('{age}', fmt(age)).replace('{pts}', fmt(pts));

  const input = row.querySelector('[data-age-input]');
  if (from !== 'input') {
    input.value = String(age);
    input.classList.remove('invalid');
    input.setAttribute('aria-invalid', 'false');
    row.querySelector(`#err-${id}`).hidden = true;
  }
  input.setAttribute('aria-valuenow', String(age));
  input.setAttribute('aria-valuetext', valueText);

  const chip = row.querySelector('[data-age-pts]');
  chip.textContent = t('agePtsChip').replace('{n}', fmt(pts));
  chip.classList.toggle('ok', pts > 0);
  chip.classList.toggle('muted', pts === 0);

  row.querySelectorAll('[data-age-step]').forEach((b) => {
    const atEnd = Number(b.dataset.ageStep) < 0 ? age <= min : age >= max;
    // aria-disabled, not disabled: a disabled button would drop keyboard focus at the end of the range.
    b.setAttribute('aria-disabled', String(atEnd));
  });

  const ruler = row.querySelector('[data-age-ruler]');
  ruler.setAttribute('aria-valuenow', String(age));
  ruler.setAttribute('aria-valuetext', valueText);
  row.querySelector('.age-tick.on')?.classList.remove('on');
  row.querySelector(`[data-age-tick="${age}"]`)?.classList.add('on');
  if (from !== 'ruler' && ruler.clientWidth) ruler.scrollLeft = (age - min) * AGE_TICK;
}

function setAge(key, value, from) {
  const row = ageRow();
  if (!row) return;
  const min = Number(row.dataset.min);
  const max = Number(row.dataset.max);
  const age = Math.max(min, Math.min(max, Math.round(value)));
  if (age !== state[key][row.dataset.age]) onFieldChange(key, row.dataset.age, age);
  paintAge(key, from);
}

function initAgeControls(key) {
  ageRulerObserver?.disconnect();
  ageRulerObserver = null;
  const row = ageRow();
  if (!row) return;
  paintAge(key);
  const ruler = row.querySelector('[data-age-ruler]');
  const min = Number(row.dataset.min);

  // The ruler is hidden on desktop. When it shows (first paint on a phone, or a window narrowed), centre it on the value.
  ageRulerObserver = new ResizeObserver(() => {
    if (ruler.clientWidth) ruler.scrollLeft = (state[key][row.dataset.age] - min) * AGE_TICK;
  });
  ageRulerObserver.observe(ruler);

  let drag = null;
  ruler.addEventListener('scroll', () => {
    if (drag) return;
    const a = min + Math.round(ruler.scrollLeft / AGE_TICK);
    if (a !== state[key][row.dataset.age]) setAge(key, a, 'ruler');
  }, { passive: true });

  // Mouse drag (touch and trackpads scroll natively).
  ruler.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, left: ruler.scrollLeft, moved: false };
    ruler.classList.add('dragging');
    ruler.setPointerCapture(e.pointerId);
  });
  ruler.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) > 3) drag.moved = true;
    ruler.scrollLeft = drag.left - (e.clientX - drag.x);
  });
  const endDrag = () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    ruler.classList.remove('dragging');
    if (moved) setAge(key, min + Math.round(ruler.scrollLeft / AGE_TICK));
  };
  ruler.addEventListener('pointerup', endDrag);
  ruler.addEventListener('pointercancel', endDrag);
  ruler.addEventListener('click', (e) => {
    const tick = e.target.closest('[data-age-tick]');
    if (tick) setAge(key, Number(tick.dataset.ageTick));
  });
}

// Arrow keys ±1, Page Up/Down ±5, Home/End to the ends. Returns true when the key was used.
function ageKey(e, key) {
  const row = ageRow();
  const age = state[key][row.dataset.age];
  const steps = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };
  let next;
  if (e.key in steps) next = age + steps[e.key];
  else if (e.key === 'Home') next = Number(row.dataset.min);
  else if (e.key === 'End') next = Number(row.dataset.max);
  else return false;
  e.preventDefault();
  setAge(key, next);
  return true;
}

function bindEvents() {
  const app = $('#app');

  // Mobile score bar folds to one line while scrolling down, and opens again on the way up.
  let lastY = window.scrollY;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 8) return;
      const bar = $('#scorebar');
      if (y > 120 && y > lastY) bar.classList.add('compact');
      else if (y < lastY) bar.classList.remove('compact');
      lastY = y;
    });
  }, { passive: true });

  app.addEventListener('input', (e) => {
    const key = routeKey();
    if (key === 'home') return;
    const el = e.target;
    if (el.matches('[data-age-input]')) {
      // Typing: apply as soon as the number is in range; otherwise flag it and keep the last valid age.
      el.value = el.value.replace(/\D/g, '').slice(0, 2);
      const row = ageRow();
      const n = Number(el.value);
      const valid = el.value !== '' && n >= Number(row.dataset.min) && n <= Number(row.dataset.max);
      // A single digit is still being typed; only flag it once the field is left.
      if (valid) setAge(key, n, 'input');
      el.classList.toggle('invalid', !valid && el.value.length > 1);
      el.setAttribute('aria-invalid', String(!valid && el.value.length > 1));
      $(`#err-${row.dataset.age}`).hidden = valid || el.value.length < 2;
    } else if (el.matches('input[type="number"][data-field]')) {
      // Out-of-range or empty input is flagged and not applied; the score keeps the last valid value.
      const n = Number(el.value);
      const valid = el.value !== '' && Number.isFinite(n) && n >= Number(el.min) && n <= Number(el.max);
      el.classList.toggle('invalid', !valid);
      el.setAttribute('aria-invalid', String(!valid));
      const err = document.getElementById(`err-${el.dataset.field}`);
      if (err) err.hidden = valid;
      if (valid) onFieldChange(key, el.dataset.field, n);
    } else if (el.matches('input[type="text"][data-field]')) {
      el.value = el.value.replace(/\D/g, '').slice(0, 5);
      onFieldChange(key, el.dataset.field, el.value);
    }
  });

  app.addEventListener('change', (e) => {
    const key = routeKey();
    if (key === 'home') return;
    const el = e.target;
    if (el.matches('input[type="checkbox"][data-field]')) {
      onFieldChange(key, el.dataset.field, el.checked);
    } else if (el.matches('select[data-field]')) {
      syncSelect(el.dataset.field, el.value);
      onFieldChange(key, el.dataset.field, el.hasAttribute('data-num') ? Number(el.value) : el.value);
    } else if (el.matches('select[data-clb]')) {
      const arr = [...state[key][el.dataset.clb]];
      arr[Number(el.dataset.idx)] = Number(el.value);
      onFieldChange(key, el.dataset.clb, arr);
    }
  });

  // Age stepper: a press steps once, holding repeats. Keyboard presses arrive as clicks with detail 0.
  let repeatDelay = 0;
  let repeatTimer = 0;
  const stopRepeat = () => { clearTimeout(repeatDelay); clearInterval(repeatTimer); };
  const stepAge = (btn) => {
    if (btn.getAttribute('aria-disabled') === 'true') { stopRepeat(); return; }
    const key = routeKey();
    setAge(key, state[key][ageRow().dataset.age] + Number(btn.dataset.ageStep));
  };
  app.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('[data-age-step]');
    if (!btn || e.button !== 0) return;
    stepAge(btn);
    repeatDelay = setTimeout(() => { repeatTimer = setInterval(() => stepAge(btn), 80); }, 420);
  });
  ['pointerup', 'pointercancel', 'pointerout'].forEach((type) => app.addEventListener(type, (e) => {
    if (type !== 'pointerout' || e.target.closest('[data-age-step]')) stopRepeat();
  }));
  app.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-age-step]')) e.preventDefault(); });

  app.addEventListener('keydown', (e) => {
    const key = routeKey();
    if (key === 'home') return;
    if (e.target.matches('[data-age-ruler]')) ageKey(e, key);
    else if (e.target.matches('[data-age-input]')) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' || e.key === 'PageDown') ageKey(e, key);
      else if (e.key === 'Enter') e.target.blur();
    }
  });
  // Leaving the number with something unusable in it puts back the last valid age.
  app.addEventListener('focusout', (e) => {
    if (e.target.matches('[data-age-input]')) paintAge(routeKey());
  });
  app.addEventListener('focusin', (e) => {
    if (e.target.matches('[data-age-input]')) e.target.select();
  });

  app.addEventListener('click', (e) => {
    const key = routeKey();
    const ageBtn = e.target.closest('[data-age-step]');
    if (ageBtn && e.detail === 0) stepAge(ageBtn);
    const seg = e.target.closest('[data-seg]');
    if (seg && key !== 'home') {
      const group = seg.parentElement;
      group.querySelectorAll('.seg').forEach((b) => { b.classList.toggle('on', b === seg); b.setAttribute('aria-pressed', String(b === seg)); });
      onFieldChange(key, seg.dataset.seg, seg.hasAttribute('data-num') ? Number(seg.dataset.value) : seg.dataset.value);
    }
    if (e.target.closest('#resetBtn') && key !== 'home') {
      state[key] = structuredClone(DEFAULTS[key]);
      save();
      renderCalc(key);
    }
  });

  $('#backBtn').addEventListener('click', () => navigate('home'));

  // In-app links have real URLs for search engines and new tabs, and switch pages without a reload.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-nav], a[data-lang-nav]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (a.dataset.langNav) switchLang(a.dataset.langNav);
    else navigate(a.dataset.nav);
  });

  $('#langBtn').addEventListener('click', () => switchLang(getLang() === 'zh' ? 'en' : 'zh'));

  $('#themeBtn').addEventListener('click', () => {
    const order = ['auto', 'light', 'dark'];
    const cur = document.documentElement.dataset.theme || 'auto';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    if (next === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try { localStorage.setItem('prroad.theme', next); } catch { /* ignore */ }
    updateChrome();
  });

  $('#detailsBtn').addEventListener('click', () => {
    const key = routeKey();
    if (key === 'home') return;
    $('#sheetBody').innerHTML = renderResult(CALCS[key], state[key]).html;
    $('#sheet').showModal();
    fillOpenTrends($('#sheetBody'));
  });
  $('#sheetClose').addEventListener('click', () => $('#sheet').close());
  $('#sheet').addEventListener('click', (e) => { if (e.target === $('#sheet')) $('#sheet').close(); });

  // Expandable draw rows: remember which are open, draw the chart on open.
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.matches('details.draw')) return;
    if (d.open) { openDraws.add(d.dataset.draw); fillTrend($('.trend', d), true); } else openDraws.delete(d.dataset.draw);
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.trend [data-range]');
    if (!b) return;
    const panel = b.closest('.trend');
    drawRange.set(panel.dataset.trend, Number(b.dataset.range));
    document.querySelectorAll(`.trend[data-trend="${CSS.escape(panel.dataset.trend)}"]`).forEach((p) => {
      if (p.closest('details').open) fillTrend(p, true);
    });
  });
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { fillOpenTrends(); if ($('#gauge')) fillGauge(false); }, 150); });

  // Back and forward between pages, and hash links. Both events can fire for one step.
  const onHistory = () => { if (routeKey() !== currentRoute) render(); else syncUrl(); };
  window.addEventListener('hashchange', onHistory);
  window.addEventListener('popstate', onHistory);
}

/* ------------------------------------------------------------------ */
/* Chrome: toolbar, collapsing title                                   */
/* ------------------------------------------------------------------ */

let heroObserver;

function updateChrome() {
  const key = routeKey();
  const lang = getLang();
  document.documentElement.lang = LOCALE[lang].html;
  updateHead(key, lang);
  $('#langGlyph').textContent = lang === 'zh' ? 'EN' : '中';
  $('#langBtn').setAttribute('aria-label', t('languageSwitch'));
  const theme = document.documentElement.dataset.theme || 'auto';
  const themeLabel = { auto: 'themeAuto', light: 'themeLight', dark: 'themeDark' }[theme];
  $('#themeBtn').setAttribute('aria-label', `${t('theme')}: ${t(themeLabel)}`);
  $('#themeBtn').title = `${t('theme')}: ${t(themeLabel)}`;
  // Browser UI colour follows a manually chosen theme too, not only the system one.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const dark = theme === 'auto' ? m.media.includes('dark') : theme === 'dark';
    m.content = dark ? '#0d2a36' : '#eaf3f4';
  });
  $('#backBtn').hidden = key === 'home';
  $('#brand').hidden = key !== 'home';
  $('#backBtn').setAttribute('aria-label', t('back'));
  $('#toolbarTitle').innerHTML = key === 'home' ? '' : `<span class="t-long">${esc(t(CALCS[key].titleKey))}</span><span class="t-short">${esc(t(key === 'crs' ? 'crsShort' : 'owpShort'))}</span>`;
  $('#brandName').textContent = t('appName');
  $('#brand').setAttribute('aria-label', `${t('appName')} · ${t('homeLink')}`);
  $('#scorebarLabel').textContent = t('yourScore');
  $('#scorebar').setAttribute('aria-label', t('yourScore'));
  $('#detailsBtn').textContent = t('details');
  $('#sheetTitle').textContent = t('breakdown');
  $('#sheetClose').textContent = t('close');
}

// Keep title and link tags in step with the page shown (scripts/build-pages.mjs writes the same values).
function updateHead(key, lang) {
  const m = pageMeta(lang, key);
  document.title = m.title;
  const set = (sel, attr, value) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, value); };
  set('meta[name="description"]', 'content', m.description);
  set('link[rel="canonical"]', 'href', m.url);
  set('meta[property="og:title"]', 'content', m.title);
  set('meta[property="og:description"]', 'content', m.description);
  set('meta[property="og:url"]', 'content', m.url);
  for (const l of ['zh', 'en']) set(`link[rel="alternate"][hreflang="${LOCALE[l].hreflang}"]`, 'href', pageUrl(l, key));
  set('link[rel="alternate"][hreflang="x-default"]', 'href', pageUrl('zh', key));
}

function switchLang(next) {
  setLang(next);
  try { localStorage.setItem('prroad.lang', getLang()); } catch { /* ignore */ }
  render(true);
}

function observeHero() {
  heroObserver?.disconnect();
  const hero = $('#hero h1') || $('h1#hero');
  if (!hero) return;
  heroObserver = new IntersectionObserver(([entry]) => {
    $('#toolbar').classList.toggle('collapsed', !entry.isIntersecting);
  }, { rootMargin: '-56px 0px 0px 0px' });
  heroObserver.observe(hero);
}

function render(keepScroll = false) {
  const key = routeKey();
  const y = window.scrollY;
  if ($('#sheet').open) $('#sheet').close();
  syncUrl();
  if (key === 'home') renderHome(); else renderCalc(key);
  updateChrome();
  observeHero();
  if (keepScroll && key === currentRoute) window.scrollTo(0, y);
  else window.scrollTo(0, 0);
  currentRoute = key;
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

// An English URL (/en/...) opens in English. Otherwise the saved choice wins, then Chinese.
{
  let saved = null;
  try { saved = localStorage.getItem('prroad.lang'); } catch { /* ignore */ }
  setLang(pathInfo().lang || saved || 'zh');
}
bindEvents();
render();
