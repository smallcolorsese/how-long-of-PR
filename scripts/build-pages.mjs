// Writes the search-engine files of the site from index.html and js/seo.js:
//   - the <head> tags of index.html (title, description, canonical, hreflang, Open Graph, JSON-LD)
//   - one static copy of index.html per page and language: crs/, oinp/, en/, en/crs/, en/oinp/
//   - sitemap.xml and robots.txt
//
// Run after changing index.html or js/seo.js:   node scripts/build-pages.mjs
// Check that the files are up to date (tests):   node scripts/build-pages.mjs --check
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, ROUTES, LOCALE, META, SITE_URL, pagePath, pageUrl, pageMeta, structuredData } from '../js/seo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function replaceBlock(html, name, body) {
  const re = new RegExp(`([ \\t]*)<!-- ${name}:start[^>]*-->[\\s\\S]*?<!-- ${name}:end -->`);
  if (!re.test(html)) throw new Error(`index.html has no ${name}:start / ${name}:end markers`);
  return html.replace(re, (_, indent) => {
    const lines = [`<!-- ${name}:start · written by scripts/build-pages.mjs from js/seo.js, do not edit by hand -->`, ...body, `<!-- ${name}:end -->`];
    return lines.map((l) => indent + l).join('\n');
  });
}

function headTags(lang, route) {
  const m = pageMeta(lang, route);
  const other = lang === 'zh' ? 'en' : 'zh';
  const json = JSON.stringify(structuredData(lang, route)).replace(/</g, '\\u003c');
  return [
    `<title>${escText(m.title)}</title>`,
    `<meta name="description" content="${escAttr(m.description)}">`,
    `<link rel="canonical" href="${m.url}">`,
    ...LANGS.map((l) => `<link rel="alternate" hreflang="${LOCALE[l].hreflang}" href="${pageUrl(l, route)}">`),
    `<link rel="alternate" hreflang="x-default" href="${pageUrl('zh', route)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escAttr(m.siteName)}">`,
    `<meta property="og:title" content="${escAttr(m.title)}">`,
    `<meta property="og:description" content="${escAttr(m.description)}">`,
    `<meta property="og:url" content="${m.url}">`,
    `<meta property="og:locale" content="${LOCALE[lang].og}">`,
    `<meta property="og:locale:alternate" content="${LOCALE[other].og}">`,
    `<meta property="og:image" content="${SITE_URL}og/${lang}.png">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${escAttr(m.siteName + ' · ' + META[lang].home.heading)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">${json}</script>`,
  ];
}

// Shown when JavaScript is off. Gives the page a heading, a summary and plain links to the other pages.
function noscriptTags(lang, route, prefix) {
  const m = pageMeta(lang, route);
  const link = (l, r, text) => `<a href="${prefix}${pagePath(l, r)}"${l !== lang ? ` hreflang="${LOCALE[l].hreflang}" lang="${LOCALE[l].html}"` : ''}>${escText(text)}</a>`;
  const others = ROUTES.filter((r) => r !== route).map((r) => link(lang, r, META[lang][r].heading));
  const other = lang === 'zh' ? 'en' : 'zh';
  return [
    '<noscript>',
    '  <div class="noscript">',
    `    <h1>${escText(m.heading)}</h1>`,
    `    <p>${escText(m.description)}</p>`,
    `    <p>${escText(lang === 'zh' ? '计算器需要开启 JavaScript。' : 'The calculator needs JavaScript.')}</p>`,
    `    <p>${[...others, link(other, route, META[lang].otherLang)].join(' · ')}</p>`,
    '  </div>',
    '</noscript>',
  ];
}

function buildPage(template, lang, route) {
  const path = pagePath(lang, route);
  const depth = path.split('/').filter(Boolean).length;
  const prefix = '../'.repeat(depth);
  let html = template.replace(/<html\b[^>]*>/, `<html lang="${LOCALE[lang].html}" data-root="${prefix || './'}">`);
  html = replaceBlock(html, 'seo', headTags(lang, route));
  html = replaceBlock(html, 'static', noscriptTags(lang, route, prefix));
  if (prefix) html = html.replace(/(href|src)="(css|fonts|js)\//g, `$1="${prefix}$2/`);
  return { file: path + 'index.html', html };
}

function sitemap() {
  const urls = ROUTES.flatMap((route) => LANGS.map((lang) => {
    const alts = [...LANGS.map((l) => [LOCALE[l].hreflang, pageUrl(l, route)]), ['x-default', pageUrl('zh', route)]]
      .map(([h, u]) => `    <xhtml:link rel="alternate" hreflang="${h}" href="${u}"/>`);
    return ['  <url>', `    <loc>${pageUrl(lang, route)}</loc>`, ...alts, '  </url>'].join('\n');
  }));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
}

const robots = () => `User-agent: *
Allow: /

Sitemap: ${SITE_URL}sitemap.xml
`;

// Every generated file, as { 'relative/path': contents }.
export async function buildAll() {
  const template = await readFile(join(ROOT, 'index.html'), 'utf8');
  const out = {};
  for (const lang of LANGS) {
    for (const route of ROUTES) {
      const { file, html } = buildPage(template, lang, route);
      out[file] = html;
    }
  }
  out['sitemap.xml'] = sitemap();
  out['robots.txt'] = robots();
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = await buildAll();
  const check = process.argv.includes('--check');
  const stale = [];
  for (const [file, contents] of Object.entries(files)) {
    const target = join(ROOT, file);
    const current = await readFile(target, 'utf8').catch(() => null);
    if (current === contents) continue;
    stale.push(file);
    if (!check) {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, contents);
    }
  }
  if (check && stale.length) {
    console.error(`Out of date, run node scripts/build-pages.mjs: ${stale.join(', ')}`);
    process.exit(1);
  }
  console.log(stale.length ? `${check ? 'Stale' : 'Wrote'}: ${stale.join(', ')}` : 'All files up to date.');
}
