// Draws the link-preview images og/zh.png and og/en.png (1200 × 630) with Playwright.
// Not part of the build: run it by hand after changing the wording, with Playwright
// installed and a Chinese font on the system:   node scripts/make-og-images.mjs
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// require() also finds a globally installed Playwright, which import does not.
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Inline the font: a page made with setContent cannot load file:// URLs.
const font = 'data:font/woff2;base64,' + (await readFile(join(ROOT, 'fonts/nunito-latin-wght-normal.woff2'))).toString('base64');

const TEXT = {
  zh: { name: 'PR 之路', line: '安大略移民打分计算器', tags: ['Express Entry CRS', '安省提名 OINP', '2026 新规'] },
  en: { name: 'Road to PR', line: 'Ontario immigration points calculator', tags: ['Express Entry CRS', 'Ontario OINP', '2026 rules'] },
};

const page = (t) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Nunito; src: url(${font}) format('woff2'); font-weight: 200 1000; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; background: #eaf3f4; color: #0d2a36;
  font-family: Nunito, 'WenQuanYi Zen Hei', 'Noto Sans CJK SC', 'PingFang SC', sans-serif; position: relative; }
.wrap { position: absolute; left: 88px; top: 84px; right: 88px; }
.brand { display: flex; align-items: center; gap: 22px; font-size: 44px; font-weight: 800; color: #0F4C63; }
.brand svg { width: 76px; height: 76px; }
h1 { margin-top: 44px; font-size: 68px; line-height: 1.15; font-weight: 800; letter-spacing: -0.5px; max-width: 980px; }
.tags { display: flex; gap: 14px; margin-top: 36px; }
.tags span { font-size: 28px; font-weight: 700; padding: 10px 22px; border-radius: 999px; background: #fff; color: #0F4C63; }
svg.sea { position: absolute; left: 0; bottom: 0; width: 1200px; height: 150px; }
</style></head><body>
<div class="wrap">
  <div class="brand"><svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="15" fill="#0F4C63"/><path d="M2 17c3-2 6-2 9 0s6 2 9 0 6-2 9 0v1a14 14 0 0 1-27 0z" fill="#5FA8C0"/><circle cx="15" cy="10.5" r="3.5" fill="#F2B705"/></svg>${t.name}</div>
  <h1>${t.line}</h1>
  <div class="tags">${t.tags.map((x) => `<span>${x}</span>`).join('')}</div>
</div>
<svg class="sea" viewBox="0 0 1200 150" preserveAspectRatio="none">
  <path d="M0 60 C150 30 150 30 300 60 S450 90 600 60 S750 30 900 60 S1050 90 1200 60 V150 H0z" fill="#5FA8C0" opacity=".55"/>
  <path d="M0 85 C150 62 150 62 300 85 S450 108 600 85 S750 62 900 85 S1050 108 1200 85 V150 H0z" fill="#0F4C63"/>
</svg>
</body></html>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await mkdir(join(ROOT, 'og'), { recursive: true });
for (const [lang, t] of Object.entries(TEXT)) {
  await tab.setContent(page(t));
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: join(ROOT, 'og', `${lang}.png`) });
}
await browser.close();
console.log('Wrote og/zh.png and og/en.png');
