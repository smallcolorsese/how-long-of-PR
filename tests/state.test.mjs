import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, sanitize } from '../js/state.js';
import { STRINGS } from '../js/i18n.js';

test('damaged saved values fall back to defaults', () => {
  const crs = sanitize('crs', { englishClb: null, age: 'abc', education: 'xxx', hasSpouse: true });
  assert.deepEqual(crs.englishClb, DEFAULTS.crs.englishClb);
  assert.equal(crs.age, DEFAULTS.crs.age);
  assert.equal(crs.education, DEFAULTS.crs.education);
  assert.equal(crs.hasSpouse, true);
  const owp = sanitize('owp', { teer: '9', englishClb: '8', frenchClb: 'none', region: 'gta', noc: 'x' });
  assert.equal(owp.teer, DEFAULTS.owp.teer);
  assert.equal(owp.englishClb, '8');
  assert.equal(owp.region, 'gta');
  assert.equal(owp.noc, DEFAULTS.owp.noc);
});

test('non-object saved state gives defaults', () => {
  assert.deepEqual(sanitize('crs', null), DEFAULTS.crs);
  assert.deepEqual(sanitize('owp', 'oops'), DEFAULTS.owp);
});

test('OWP note says TEER 0-3 can be Express Entry-aligned', () => {
  assert.match(STRINGS.zh.owpNotEe, /TEER 0–3/);
  assert.doesNotMatch(STRINGS.zh.owpNotEe, /不是 EE 对接/);
  assert.match(STRINGS.en.owpNotEe, /Express Entry/);
});
