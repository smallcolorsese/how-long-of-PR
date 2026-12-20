import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildAll } from '../scripts/build-pages.mjs';
import { buildHistory } from '../scripts/update-ee-history.mjs';

const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const headers = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]));
const csp = headers['Content-Security-Policy'];
const scriptSrc = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));

test('every inline script on every page is allowed by its hash in the CSP (update vercel.json after editing one)', async () => {
  const files = await buildAll();
  for (const [file, html] of Object.entries(files)) {
    if (!file.endsWith('.html')) continue;
    for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
      assert.ok(scriptSrc.includes(hash), `${file}: inline script not in CSP, add ${hash}`);
    }
  }
});

test('no inline event handlers or javascript: URLs (the CSP blocks them)', async () => {
  const sources = ['index.html', 'js/app.js', 'js/chart.js', 'js/gauge.js'];
  for (const f of sources) {
    const text = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\son[a-z]+="/, `${f} has an inline event handler`);
    assert.doesNotMatch(text, /javascript:/i, `${f} has a javascript: URL`);
  }
});

test('security headers are set', () => {
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(scriptSrc, /unsafe-inline|unsafe-eval/);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.ok(headers['Referrer-Policy']);
  assert.ok(headers['Permissions-Policy']);
});

test('draw data that is not shaped like a real round is refused', () => {
  const ok = { drawNumber: '400', drawDate: '2026-12-01', drawName: 'Canadian Experience Class', drawSize: '1,000', drawCRS: '520' };
  assert.doesNotThrow(() => buildHistory([ok]));
  assert.throws(() => buildHistory([ok, { ...ok, drawDate: "2026-12-02';alert(1);//" }]), /bad drawDate/);
  assert.throws(() => buildHistory([ok, { ...ok, drawCRS: '<img src=x>' }]), /bad drawCRS/);
  assert.throws(() => buildHistory([ok, { ...ok, drawSize: 'lots' }]), /bad drawSize/);
  // Old rounds outside the kept window may be odd without stopping the update.
  assert.doesNotThrow(() => buildHistory([ok, { ...ok, drawDate: '2015-01-31', drawCRS: 'N/A' }]));
});
