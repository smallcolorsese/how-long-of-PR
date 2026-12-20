import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typeOf, buildHistory } from '../scripts/update-ee-history.mjs';
import { EE_HISTORY } from '../js/ee-history.js';

test('draw names map to site types', () => {
  assert.equal(typeOf('Canadian Experience Class'), 'cec');
  assert.equal(typeOf('French-Language proficiency 2026-Version 2'), 'french');
  assert.equal(typeOf('Healthcare and social services occupations (Version 2)'), 'healthcare');
  assert.equal(typeOf('Provincial Nominee Program'), 'pnp');
});

test('buildHistory keeps the window, sorts by date, parses numbers', () => {
  const rounds = [
    { drawNumber: '3', drawDate: '2026-12-01', drawName: 'Canadian Experience Class', drawSize: '1,000', drawCRS: '520' },
    { drawNumber: '1', drawDate: '2025-01-01', drawName: 'Canadian Experience Class', drawSize: '500', drawCRS: '500' },
    { drawNumber: '2', drawDate: '2026-06-01', drawName: 'Canadian Experience Class', drawSize: '2000', drawCRS: '510' },
  ];
  const { latest, byType } = buildHistory(rounds, 365);
  assert.equal(latest, '2026-12-01');
  assert.deepEqual(byType.cec.map((d) => d.date), ['2026-06-01', '2026-12-01']);
  assert.equal(byType.cec[1].size, 1000);
});

test('generated history is sorted and has numeric cut-offs', () => {
  for (const list of Object.values(EE_HISTORY)) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].date <= list[i].date);
    for (const d of list) assert.ok(Number.isFinite(d.crs) && Number.isFinite(d.size));
  }
});
