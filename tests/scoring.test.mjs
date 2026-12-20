import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreCRS, scoreOWP, parseNoc } from '../js/scoring.js';

const base = {
  hasSpouse: false, age: 29, education: 'master',
  firstLang: [9, 9, 9, 9], secondLang: null,
  canadianWorkYears: 0, highWageExp: 'none', jobOffer: 'none',
  foreignWorkYears: 0, certificateOfQualification: false,
  sibling: false, frenchNclc: null, englishClb: [9, 9, 9, 9],
  canadianEducation: 'none', pnp: false,
};

test('CRS single applicant, master, CLB9, no work', () => {
  const r = scoreCRS(base);
  // age 110 + edu 135 + lang 124 + transfer edu+lang 50
  assert.equal(r.total, 110 + 135 + 124 + 50);
});

test('CRS spouse table, age 30', () => {
  const r = scoreCRS({ ...base, hasSpouse: true, age: 30, spouse: { education: 'bachelor', lang: [7, 7, 7, 7], canadianWorkYears: 1 } });
  // 95 + 126 + 116 + 50 transfer + spouse (8 + 12 + 5)
  assert.equal(r.total, 95 + 126 + 116 + 50 + 25);
});

test('CRS LMI takes the higher of Canadian work or job offer, not both', () => {
  const work = scoreCRS({ ...base, canadianWorkYears: 3, highWageExp: 'x15' });
  const lmiWork = work.sections[0].items[4];
  assert.equal(lmiWork.key, 'lmiWork');
  assert.equal(lmiWork.points, 64 + 40);
  const offer = scoreCRS({ ...base, canadianWorkYears: 1, jobOffer: 'x20' });
  const lmiOffer = offer.sections[0].items[4];
  assert.equal(lmiOffer.key, 'lmiOffer');
  assert.equal(lmiOffer.points, 100);
});

test('CRS high-wage experience needs at least 1 year of Canadian work', () => {
  const r = scoreCRS({ ...base, canadianWorkYears: 0, highWageExp: 'x20' });
  assert.equal(r.sections[0].items[4].points, 0);
});

test('CRS skill transferability caps', () => {
  const r = scoreCRS({ ...base, canadianWorkYears: 2, foreignWorkYears: 3, certificateOfQualification: true });
  const t = r.sections[2];
  assert.equal(t.items[0].points, 50); // edu capped
  assert.equal(t.items[1].points, 50);
  assert.equal(t.points, 100); // overall cap
});

test('CRS French bonus and PNP', () => {
  const r = scoreCRS({ ...base, frenchNclc: [7, 7, 7, 7], englishClb: [5, 6, 5, 5], pnp: true });
  const add = r.sections[3];
  assert.equal(add.items[1].points, 50);
  assert.equal(add.points, 600);
  assert.equal(r.totalWithPnp, r.total);
  const noEng = scoreCRS({ ...base, frenchNclc: [8, 8, 8, 8], englishClb: null });
  assert.equal(noEng.sections[3].items[1].points, 25);
});

test('CRS second language capped at 24 single', () => {
  const r = scoreCRS({ ...base, secondLang: [9, 9, 9, 9] });
  assert.equal(r.sections[0].items[3].points, 24);
});

test('parseNoc', () => {
  assert.deepEqual(parseNoc('21232'), { category: 2, teer: 1 });
  assert.equal(parseNoc('2123'), null);
});

test('OWP full score is 132', () => {
  const r = scoreOWP({
    teer: 0, category: 3, wage: 50, monthsInPosition: 30, earnings: 90000, status: 'work',
    education: 'phd_med', canadianCredentials: 2, englishClb: 9, frenchClb: 7, region: 'northern',
  });
  assert.equal(r.total, 132);
});

test('OWP falls back to Ontario experience under 6 months in position', () => {
  const r = scoreOWP({
    teer: 1, category: 2, wage: 36, monthsInPosition: 3, monthsInOntario: 20, earnings: 55000,
    status: 'study', education: 'master', canadianCredentials: 1, englishClb: 8, frenchClb: null, region: 'toronto',
  });
  // 9 + 6 + 12 + 9 + 6 + 5 + 8 + 5 + 12 + 5 + 0
  assert.equal(r.total, 77);
  assert.equal(r.sections[0].items[3].basis, 'ontario');
});

test('OWP physician ignores wage', () => {
  const r = scoreOWP({ physician: true, teer: 1, category: 3, wage: 100, monthsInPosition: 12, englishClb: 9, region: 'gta' });
  assert.equal(r.sections[0].items[2].points, 0);
  assert.equal(r.sections[0].items[3].points, 12);
});

test('CRS work-length points match the official table', () => {
  const single = [0, 40, 53, 64, 72, 80];
  const spouse = [0, 35, 46, 56, 63, 70];
  for (let y = 0; y <= 5; y++) {
    assert.equal(scoreCRS({ ...base, canadianWorkYears: y }).sections[0].items[4].points, single[y]);
    assert.equal(scoreCRS({ ...base, hasSpouse: true, spouse: { education: 'none', lang: [0, 0, 0, 0], canadianWorkYears: 0 }, canadianWorkYears: y }).sections[0].items[4].points, spouse[y]);
  }
});

test('OWP uses the higher of English and French', () => {
  const r = scoreOWP({ teer: 1, category: 2, englishClb: 6, frenchClb: 9, region: 'toronto' });
  assert.equal(r.sections[2].items[0].points, 15);
  assert.equal(r.sections[2].items[1].points, 10);
});

test('crsAgePoints matches the CRS age table and the score', async () => {
  const { crsAgePoints } = await import('../js/scoring.js');
  assert.equal(crsAgePoints(16, false), 0);
  assert.equal(crsAgePoints(17, false), 0);
  assert.equal(crsAgePoints(18, false), 99);
  assert.equal(crsAgePoints(25, false), 110);
  assert.equal(crsAgePoints(25, true), 100);
  assert.equal(crsAgePoints(44, false), 6);
  assert.equal(crsAgePoints(45, false), 0);
  assert.equal(crsAgePoints(70, true), 0);
});
