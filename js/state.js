// Saved calculator state: defaults and validation of what comes back from localStorage.
import { EDU_LEVELS, OWP_EDU, OWP_REGIONS } from './scoring.js';

export const DEFAULTS = {
  crs: {
    hasSpouse: false, age: 29, education: 'bachelor',
    hasEnglish: true, englishClb: [7, 7, 7, 7],
    hasFrench: false, frenchClb: [3, 3, 3, 3],
    canadianWorkYears: 0, highWageExp: 'none', jobOffer: 'none',
    foreignWorkYears: 0, certificateOfQualification: false,
    spouseEducation: 'bachelor', spouseLang: [3, 3, 3, 3], spouseWork: 0,
    sibling: false, canadianEducation: 'none', pnp: false,
  },
  owp: {
    physician: false, noc: '', teer: 1, category: 2, wage: 30, region: 'toronto',
    monthsInPosition: 0, monthsInOntario: 0, earnings: 0, status: 'work',
    education: 'bachelor', canadianCredentials: 0, englishClb: 7, frenchClb: 'none',
  },
};

// Validators for saved values. Anything that fails falls back to the default,
// so an old or damaged saved state can never break rendering.
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isBool = (v) => typeof v === 'boolean';
const isClb4 = (v) => Array.isArray(v) && v.length === 4 && v.every(isNum);
const oneOf = (list) => (v) => list.map(String).includes(String(v));
const isClbOrNone = (v) => v === 'none' || (Number.isFinite(Number(v)) && String(v).trim() !== '');
const VALID = {
  crs: {
    hasSpouse: isBool, age: isNum, education: oneOf(EDU_LEVELS),
    hasEnglish: isBool, englishClb: isClb4, hasFrench: isBool, frenchClb: isClb4,
    canadianWorkYears: isNum, highWageExp: oneOf(['none', 'x13', 'x15', 'x20']), jobOffer: oneOf(['none', 'x13', 'x15', 'x20']),
    foreignWorkYears: isNum, certificateOfQualification: isBool,
    spouseEducation: oneOf(EDU_LEVELS), spouseLang: isClb4, spouseWork: isNum,
    sibling: isBool, canadianEducation: oneOf(['none', 'short', 'long']), pnp: isBool,
  },
  owp: {
    physician: isBool, noc: (v) => typeof v === 'string' && /^\d{0,5}$/.test(v),
    teer: oneOf([0, 1, 2, 3, 4, 5]), category: oneOf([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    wage: isNum, region: oneOf(OWP_REGIONS), monthsInPosition: isNum, monthsInOntario: isNum, earnings: isNum,
    status: oneOf(['work', 'study', 'none']), education: oneOf(OWP_EDU), canadianCredentials: oneOf([0, 1, 2]),
    englishClb: isClbOrNone, frenchClb: isClbOrNone,
  },
};

export function sanitize(key, raw) {
  const out = structuredClone(DEFAULTS[key]);
  if (!raw || typeof raw !== 'object') return out;
  for (const [field, ok] of Object.entries(VALID[key])) {
    if (field in raw && ok(raw[field])) out[field] = raw[field];
  }
  if (key === 'owp') { out.teer = Number(out.teer); out.category = Number(out.category); out.canadianCredentials = Number(out.canadianCredentials); }
  return out;
}
