// Scoring rules.
// CRS: IRCC "Comprehensive Ranking System (CRS) criteria", page dated 2026-11-03.
// OINP: Ontario Workforce Priority (OWP) stream EOI scoring factors, ontario.ca (2026 redesign).

/* ------------------------------------------------------------------ */
/* CRS                                                                 */
/* ------------------------------------------------------------------ */

// [with spouse, without spouse]
const CRS_AGE = {
  17: [0, 0], 18: [90, 99], 19: [95, 105],
  20: [100, 110], 21: [100, 110], 22: [100, 110], 23: [100, 110], 24: [100, 110],
  25: [100, 110], 26: [100, 110], 27: [100, 110], 28: [100, 110], 29: [100, 110],
  30: [95, 105], 31: [90, 99], 32: [85, 94], 33: [80, 88], 34: [75, 83],
  35: [70, 77], 36: [65, 72], 37: [60, 66], 38: [55, 61], 39: [50, 55],
  40: [45, 50], 41: [35, 39], 42: [25, 28], 43: [15, 17], 44: [5, 6],
};

/** CRS age points: 0 at 17 or younger and at 45 or older. */
export function crsAgePoints(age, hasSpouse) {
  const a = Math.floor(Number(age) || 0);
  return a <= 17 || a >= 45 ? 0 : CRS_AGE[a][hasSpouse ? 0 : 1];
}

// Education levels shared by the applicant and spouse.
export const EDU_LEVELS = [
  'none',        // less than secondary
  'secondary',   // secondary diploma
  'one_year',    // 1-year post-secondary
  'two_year',    // 2-year post-secondary
  'bachelor',    // bachelor's or 3+ year program
  'two_or_more', // two or more credentials, one 3+ years
  'master',      // master's or professional degree
  'phd',
];

const CRS_EDU = {
  none: [0, 0], secondary: [28, 30], one_year: [84, 90], two_year: [91, 98],
  bachelor: [112, 120], two_or_more: [119, 128], master: [126, 135], phd: [140, 150],
};

const SPOUSE_EDU = {
  none: 0, secondary: 2, one_year: 6, two_year: 7, bachelor: 8, two_or_more: 9, master: 10, phd: 10,
};

function firstLangPerAbility(clb, spouse) {
  const i = spouse ? 0 : 1;
  if (clb >= 10) return [32, 34][i];
  if (clb === 9) return [29, 31][i];
  if (clb === 8) return [22, 23][i];
  if (clb === 7) return [16, 17][i];
  if (clb === 6) return [8, 9][i];
  if (clb >= 4) return 6;
  return 0;
}

function secondLangPerAbility(clb) {
  if (clb >= 9) return 6;
  if (clb >= 7) return 3;
  if (clb >= 5) return 1;
  return 0;
}

function spouseLangPerAbility(clb) {
  if (clb >= 9) return 5;
  if (clb >= 7) return 3;
  if (clb >= 5) return 1;
  return 0;
}

const CAN_WORK_LEN = { 0: [0, 0], 1: [35, 40], 2: [46, 53], 3: [56, 64], 4: [63, 72], 5: [70, 80] };
const SPOUSE_CAN_WORK = { 0: 0, 1: 5, 2: 7, 3: 8, 4: 9, 5: 10 };

// High-wage Canadian work experience (12+ months): multiple of median wage.
const HIGH_WAGE_EXP = { none: 0, x13: 20, x15: 40, x20: 70 };
// High-wage job offer.
const HIGH_WAGE_OFFER = { none: 0, x13: 50, x15: 70, x20: 100 };

const clampYears = (y) => Math.max(0, Math.min(5, Math.floor(Number(y) || 0)));
const minOf = (arr) => Math.min(...arr.map((v) => Number(v) || 0));

// Credential tier used by skill transferability.
function eduTier(level) {
  if (level === 'none' || level === 'secondary') return 0;
  if (level === 'one_year' || level === 'two_year' || level === 'bachelor') return 1;
  return 2; // two_or_more, master, phd
}

/**
 * Compute CRS score.
 * @param {object} p
 *  hasSpouse: boolean          spouse coming along and not a citizen/PR
 *  age: number
 *  education: EDU_LEVELS
 *  firstLang: [r,w,s,l] CLB    first official language
 *  secondLang: [r,w,s,l] CLB | null
 *  canadianWorkYears: 0..5
 *  highWageExp: 'none'|'x13'|'x15'|'x20'
 *  jobOffer: 'none'|'x13'|'x15'|'x20'
 *  foreignWorkYears: number
 *  certificateOfQualification: boolean
 *  spouse: { education, lang: [r,w,s,l], canadianWorkYears }
 *  sibling: boolean
 *  frenchNclc: [r,w,s,l] | null   French test result (NCLC)
 *  englishClb: [r,w,s,l] | null   English test result (CLB)
 *  canadianEducation: 'none'|'short'|'long'   1-2 years / 3+ years
 *  pnp: boolean
 */
export function scoreCRS(p) {
  const s = !!p.hasSpouse;
  const col = s ? 0 : 1;

  const agePts = crsAgePoints(p.age, s);
  const eduPts = (CRS_EDU[p.education] || [0, 0])[col];

  const first = (p.firstLang || [0, 0, 0, 0]).map(Number);
  const firstPts = first.reduce((sum, c) => sum + firstLangPerAbility(c, s), 0);
  const second = p.secondLang ? p.secondLang.map(Number) : null;
  const secondPts = second
    ? Math.min(s ? 22 : 24, second.reduce((sum, c) => sum + secondLangPerAbility(c), 0))
    : 0;

  const cwy = clampYears(p.canadianWorkYears);
  const workLenPts = CAN_WORK_LEN[cwy][col];
  const highWagePts = cwy >= 1 ? (HIGH_WAGE_EXP[p.highWageExp] || 0) : 0;
  const canWorkPts = workLenPts + highWagePts;
  const offerPts = HIGH_WAGE_OFFER[p.jobOffer] || 0;
  // Points are given for either Canadian work experience or a job offer, not both.
  const lmiUsesOffer = offerPts > canWorkPts;
  const lmiPts = Math.min(s ? 140 : 150, Math.max(canWorkPts, offerPts));

  const core = agePts + eduPts + firstPts + secondPts + lmiPts;

  // Spouse factors
  let spouseEdu = 0, spouseLang = 0, spouseWork = 0;
  if (s && p.spouse) {
    spouseEdu = SPOUSE_EDU[p.spouse.education] || 0;
    spouseLang = Math.min(20, (p.spouse.lang || [0, 0, 0, 0])
      .reduce((sum, c) => sum + spouseLangPerAbility(Number(c)), 0));
    spouseWork = SPOUSE_CAN_WORK[clampYears(p.spouse.canadianWorkYears)];
  }
  const spouseTotal = spouseEdu + spouseLang + spouseWork;

  // Skill transferability
  const minFirst = minOf(first);
  const langBand = minFirst >= 9 ? 2 : minFirst >= 7 ? 1 : 0; // 0: none, 1: CLB7+ (one <9), 2: all CLB9+
  const canBand = cwy >= 2 ? 2 : cwy === 1 ? 1 : 0;
  const tier = eduTier(p.education);
  const fy = Math.floor(Number(p.foreignWorkYears) || 0);
  const foreignBand = fy >= 3 ? 2 : fy >= 1 ? 1 : 0;

  const combo = (a, b) => {
    // a = credential/foreign tier (0,1,2), b = partner band (0,1,2)
    if (a === 0 || b === 0) return 0;
    const table = { 1: [13, 25], 2: [25, 50] };
    return table[a][b - 1];
  };
  const eduLang = combo(tier, langBand);
  const eduCan = combo(tier, canBand);
  const eduTransfer = Math.min(50, eduLang + eduCan);
  const forLang = combo(foreignBand, langBand);
  const forCan = combo(foreignBand, canBand);
  const foreignTransfer = Math.min(50, forLang + forCan);
  let certPts = 0;
  if (p.certificateOfQualification) {
    if (minFirst >= 7) certPts = 50;
    else if (minFirst >= 5) certPts = 25;
  }
  const transfer = Math.min(100, eduTransfer + foreignTransfer + certPts);

  // Additional points
  const siblingPts = p.sibling ? 15 : 0;
  let frenchPts = 0;
  if (p.frenchNclc && minOf(p.frenchNclc) >= 7) {
    const eng = p.englishClb ? minOf(p.englishClb) : 0;
    frenchPts = eng >= 5 ? 50 : 25;
  }
  const canEduPts = p.canadianEducation === 'long' ? 30 : p.canadianEducation === 'short' ? 15 : 0;
  const pnpPts = p.pnp ? 600 : 0;
  const additional = Math.min(600, siblingPts + frenchPts + canEduPts + pnpPts);

  const base = core + spouseTotal + transfer;
  const total = base + additional;
  const totalWithoutPnp = base + Math.min(600, siblingPts + frenchPts + canEduPts);
  // Additional points are capped at 600, so a nomination always brings the section to 600.
  const totalWithPnp = base + 600;

  return {
    total,
    totalWithoutPnp,
    totalWithPnp,
    sections: [
      {
        key: 'core', points: core, max: s ? 530 : 570,
        items: [
          { key: 'age', points: agePts, max: s ? 100 : 110 },
          { key: 'education', points: eduPts, max: s ? 140 : 150 },
          { key: 'firstLang', points: firstPts, max: s ? 128 : 136 },
          { key: 'secondLang', points: secondPts, max: s ? 22 : 24 },
          { key: lmiUsesOffer ? 'lmiOffer' : 'lmiWork', points: lmiPts, max: s ? 140 : 150 },
        ],
      },
      {
        key: 'spouse', points: spouseTotal, max: s ? 40 : 0,
        items: s ? [
          { key: 'spouseEdu', points: spouseEdu, max: 10 },
          { key: 'spouseLang', points: spouseLang, max: 20 },
          { key: 'spouseWork', points: spouseWork, max: 10 },
        ] : [],
      },
      {
        key: 'transfer', points: transfer, max: 100,
        items: [
          { key: 'eduTransfer', points: eduTransfer, max: 50 },
          { key: 'foreignTransfer', points: foreignTransfer, max: 50 },
          { key: 'certTransfer', points: certPts, max: 50 },
        ],
      },
      {
        key: 'additional', points: additional, max: 600,
        items: [
          { key: 'sibling', points: siblingPts, max: 15 },
          { key: 'french', points: frenchPts, max: 50 },
          { key: 'canEdu', points: canEduPts, max: 30 },
          { key: 'pnp', points: pnpPts, max: 600 },
        ],
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* OINP — Ontario Workforce Priority stream                            */
/* ------------------------------------------------------------------ */

export const OWP_REGIONS = ['northern', 'eastern', 'central', 'southwestern', 'gta', 'toronto'];
export const OWP_EDU = [
  'phd_med', 'master', 'above_bachelor', 'bachelor', 'ocgc', 'below_bachelor', 'college', 'trades', 'none',
];

const OWP_EDU_PTS = {
  phd_med: 10, master: 8, above_bachelor: 6, bachelor: 6,
  ocgc: 5, below_bachelor: 5, college: 5, trades: 5, none: 0,
};
const OWP_REGION_PTS = { northern: 15, eastern: 10, central: 10, southwestern: 10, gta: 5, toronto: 0 };
const OWP_CATEGORY_PTS = { 0: 4, 1: 4, 2: 6, 3: 10, 4: 4, 5: 2, 6: 2, 7: 8, 8: 4, 9: 4 };

/** Derive TEER and broad category from a 5-digit NOC code. */
export function parseNoc(code) {
  const m = String(code || '').trim().match(/^(\d)(\d)\d{3}$/);
  if (!m) return null;
  return { category: Number(m[1]), teer: Number(m[2]) };
}

function owpWagePts(w) {
  const v = Number(w) || 0;
  if (v >= 40) return 15;
  if (v >= 35) return 12;
  if (v >= 30) return 10;
  if (v >= 25) return 8;
  if (v >= 20) return 5;
  return 0;
}

function monthsBand(m, pts) {
  // pts = [>24, 13-24, 6-12]
  const v = Number(m) || 0;
  if (v > 24) return pts[0];
  if (v >= 13) return pts[1];
  if (v >= 6) return pts[2];
  return 0;
}

function owpEarnings(e) {
  const v = Number(e) || 0;
  if (v >= 80000) return 10;
  if (v >= 70000) return 8;
  if (v >= 50000) return 6;
  if (v >= 30000) return 4;
  return 0;
}

function owpLangPts(clb) {
  if (clb >= 9) return 15;
  if (clb === 8) return 12;
  if (clb === 7) return 8;
  if (clb === 6) return 4;
  return 0;
}

/**
 * Compute OWP EOI score.
 * @param {object} p
 *  physician: boolean          self-employed physician (no job offer)
 *  teer: 0..5
 *  category: 0..9
 *  wage: number (CAD/hour)
 *  monthsInPosition: number    full-time months in the job offer position (physician: months of Ontario practice)
 *  monthsInOntario: number     full-time (or part-time equivalent) months working in Ontario
 *  earnings: number            highest annual earnings on a CRA NOA in the last 5 years
 *  status: 'work'|'study'|'none'
 *  education: OWP_EDU
 *  canadianCredentials: 0|1|2  (2 = more than one)
 *  englishClb: number|null     lowest CLB across the 4 abilities
 *  frenchClb: number|null
 *  region: OWP_REGIONS
 */
export function scoreOWP(p) {
  const teerPts = [9, 9, 6, 6, 0, 0][Number(p.teer)] ?? 0;
  const catPts = OWP_CATEGORY_PTS[Number(p.category)] ?? 0;
  const wagePts = p.physician ? 0 : owpWagePts(p.wage);

  let workPts;
  let workBasis;
  if (p.physician) {
    workPts = monthsBand(p.monthsInPosition, [18, 15, 12]);
    workBasis = 'physician';
  } else if ((Number(p.monthsInPosition) || 0) >= 6) {
    workPts = monthsBand(p.monthsInPosition, [18, 15, 12]);
    workBasis = 'position';
  } else {
    workPts = monthsBand(p.monthsInOntario, [12, 9, 6]);
    workBasis = 'ontario';
  }

  const earnPts = owpEarnings(p.earnings);
  const statusPts = p.status === 'work' ? 10 : p.status === 'study' ? 5 : 0;
  const eduPts = OWP_EDU_PTS[p.education] ?? 0;
  const credPts = Number(p.canadianCredentials) >= 2 ? 10 : Number(p.canadianCredentials) === 1 ? 5 : 0;

  const en = p.englishClb == null ? null : Number(p.englishClb);
  const fr = p.frenchClb == null ? null : Number(p.frenchClb);
  const best = Math.max(en ?? 0, fr ?? 0);
  const langPts = owpLangPts(best);
  let knowPts = 0;
  if (en != null && fr != null && en >= 6 && fr >= 6) knowPts = 10;
  else if (en != null || fr != null) knowPts = 5;

  const regionPts = OWP_REGION_PTS[p.region] ?? 0;

  const sections = [
    {
      key: 'owpLabour', items: [
        { key: 'teer', points: teerPts, max: 9 },
        { key: 'category', points: catPts, max: 10 },
        { key: 'wage', points: wagePts, max: 15 },
        { key: 'ontarioWork', points: workPts, max: 18, basis: workBasis },
        { key: 'earnings', points: earnPts, max: 10 },
        { key: 'status', points: statusPts, max: 10 },
      ],
    },
    {
      key: 'owpEducation', items: [
        { key: 'owpEdu', points: eduPts, max: 10 },
        { key: 'credentials', points: credPts, max: 10 },
      ],
    },
    {
      key: 'owpLanguage', items: [
        { key: 'owpLang', points: langPts, max: 15 },
        { key: 'bilingual', points: knowPts, max: 10 },
      ],
    },
    {
      key: 'owpRegion', items: [
        { key: 'region', points: regionPts, max: 15 },
      ],
    },
  ];
  for (const sec of sections) {
    sec.points = sec.items.reduce((a, i) => a + i.points, 0);
    sec.max = sec.items.reduce((a, i) => a + i.max, 0);
  }
  const total = sections.reduce((a, s) => a + s.points, 0);
  return { total, max: 132, sections };
}
