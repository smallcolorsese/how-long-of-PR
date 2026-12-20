import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildAll } from '../scripts/build-pages.mjs';
import { parsePath, pagePath, pageUrl, LANGS, ROUTES, structuredData } from '../js/seo.js';

test('generated pages, sitemap and robots.txt are up to date (run node scripts/build-pages.mjs)', async () => {
  const files = await buildAll();
  for (const [file, contents] of Object.entries(files)) {
    const onDisk = await readFile(new URL(`../${file}`, import.meta.url), 'utf8').catch(() => null);
    assert.equal(onDisk, contents, `${file} is out of date`);
  }
});

test('paths and URLs round-trip', () => {
  for (const lang of LANGS) {
    for (const route of ROUTES) {
      const back = parsePath(pagePath(lang, route));
      assert.equal(back.route, route);
      assert.equal(back.lang ?? 'zh', lang);
    }
  }
  assert.deepEqual(parsePath(''), { lang: null, route: 'home' });
  assert.deepEqual(parsePath('index.html'), { lang: null, route: 'home' });
  assert.deepEqual(parsePath('en/oinp/index.html'), { lang: 'en', route: 'owp' });
  assert.equal(pageUrl('en', 'owp'), 'https://howlongpr.site/en/oinp/');
  assert.equal(pageUrl('zh', 'home'), 'https://howlongpr.site/');
});

test('every page has its own title, description, canonical and hreflang set', async () => {
  const files = await buildAll();
  const pages = Object.entries(files).filter(([f]) => f.endsWith('.html'));
  assert.equal(pages.length, 6);
  const titles = new Set();
  const descriptions = new Set();
  for (const [file, html] of pages) {
    const loc = 'https://howlongpr.site/' + file.replace(/index\.html$/, '');
    assert.match(html, new RegExp(`<link rel="canonical" href="${loc}">`), file);
    assert.match(html, new RegExp(`<meta property="og:url" content="${loc}">`), file);
    assert.match(html, /hreflang="zh-Hans"/, file);
    assert.match(html, /hreflang="en"/, file);
    assert.match(html, /hreflang="x-default"/, file);
    assert.equal((html.match(/<title>/g) || []).length, 1, file);
    titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
    descriptions.add(html.match(/<meta name="description" content="(.*?)">/)[1]);
    // Assets resolve from the page's own folder.
    const depth = file.split('/').length - 1;
    assert.match(html, new RegExp(`href="${'\\.\\./'.repeat(depth)}css/style\\.css"`), file);
    assert.match(html, new RegExp(`data-root="${depth ? '(\\.\\./)'.repeat(depth) : '\\./'}"`), file);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    assert.equal(ld['@context'], 'https://schema.org');
  }
  assert.equal(titles.size, 6);
  assert.equal(descriptions.size, 6);
  assert.match(files['en/index.html'], /<html lang="en"/);
  assert.match(files['index.html'], /<html lang="zh-CN"/);
});

test('sitemap lists every page with its language alternates, robots.txt points to it', async () => {
  const files = await buildAll();
  const locs = [...files['sitemap.xml'].matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, 6);
  for (const lang of LANGS) for (const route of ROUTES) assert.ok(locs.includes(pageUrl(lang, route)));
  assert.equal((files['sitemap.xml'].match(/<xhtml:link /g) || []).length, 18);
  assert.match(files['robots.txt'], /^Sitemap: https:\/\/howlongpr\.site\/sitemap\.xml$/m);
});

test('calculator pages describe a free web app with a breadcrumb', () => {
  const graph = structuredData('en', 'crs')['@graph'];
  const app = graph.find((n) => n['@type'] === 'WebApplication');
  assert.equal(app.url, 'https://howlongpr.site/en/crs/');
  assert.equal(app.offers.price, '0');
  const crumbs = graph.find((n) => n['@type'] === 'BreadcrumbList').itemListElement;
  assert.deepEqual(crumbs.map((c) => c.item), ['https://howlongpr.site/en/', 'https://howlongpr.site/en/crs/']);
});
