// Page metadata for search engines and link previews, shared by the browser app
// (document.title and <head> tags after in-app navigation) and by
// scripts/build-pages.mjs, which writes one static HTML file per page and language.
//
// Every page has a real URL that search engines can index:
//   /            Chinese home       /en/         English home
//   /crs/        Chinese CRS        /en/crs/     English CRS
//   /oinp/       Chinese OINP       /en/oinp/    English OINP
// Old hash links (#/crs, #/oinp) still work and are moved to these URLs in the browser.

export const SITE_URL = 'https://howlongpr.site/';
export const LANGS = ['zh', 'en'];
export const ROUTES = ['home', 'crs', 'owp'];

// Locale codes for the different places that need one.
export const LOCALE = {
  zh: { html: 'zh-CN', hreflang: 'zh-Hans', og: 'zh_CN' },
  en: { html: 'en', hreflang: 'en', og: 'en_CA' },
};

const SLUG = { home: '', crs: 'crs/', owp: 'oinp/' };

// Path of a page relative to the site root, e.g. 'en/crs/' or '' for the Chinese home.
export function pagePath(lang, route) {
  return (lang === 'en' ? 'en/' : '') + SLUG[route];
}

export function pageUrl(lang, route) {
  return SITE_URL + pagePath(lang, route);
}

// Reads a path relative to the site root back into { lang, route }.
// lang is null when the path does not name one (the Chinese pages have no prefix).
export function parsePath(rel) {
  const parts = rel.replace(/index\.html$/, '').split('/').filter(Boolean);
  let lang = null;
  if (parts[0] === 'en') { lang = 'en'; parts.shift(); }
  const route = parts[0] === 'crs' ? 'crs' : parts[0] === 'oinp' ? 'owp' : 'home';
  return { lang, route };
}

export const META = {
  zh: {
    siteName: 'PR 之路',
    home: {
      title: 'PR 之路 · 安大略移民打分计算器（CRS + OINP）',
      description: '按 2026 年现行政策，免费计算 Express Entry CRS 分数和安省提名 OINP（Ontario Workforce Priority）分数，并对比最新抽签分数线。',
      heading: '安大略移民打分计算器',
    },
    crs: {
      title: 'Express Entry CRS 分数计算器（2026 新规）· PR 之路',
      description: '按 IRCC 2026-11-03 版标准计算 CRS 分数，含劳动力市场融入因子、法语加分和省提名 +600，并与最近的 CEC、法语、PNP 抽签分数线对比。',
      heading: 'Express Entry CRS 分数计算器',
    },
    owp: {
      title: '安省提名 OINP 打分计算器（Ontario Workforce Priority）· PR 之路',
      description: '按 2026 年安省 OINP Ontario Workforce Priority 类别 EOI 规则计算分数（满分 132），并查看最近的 OWP 抽签分数线。',
      heading: '安省提名 OINP 打分计算器',
    },
    breadcrumbHome: '首页',
    otherLang: 'English version',
  },
  en: {
    siteName: 'Road to PR',
    home: {
      title: 'Road to PR · Ontario immigration points calculator (CRS + OINP)',
      description: 'Free calculator for your Express Entry CRS score and Ontario OINP (Ontario Workforce Priority) score under the 2026 rules, compared with the latest draw cut-offs.',
      heading: 'Ontario immigration points calculator',
    },
    crs: {
      title: 'Express Entry CRS score calculator (2026 rules) · Road to PR',
      description: 'Calculate your CRS score under the IRCC criteria of 3 November 2026, including the labour market integration factor, French bonus and +600 provincial nomination, and compare it with recent CEC, French and PNP cut-offs.',
      heading: 'Express Entry CRS score calculator',
    },
    owp: {
      title: 'OINP points calculator (Ontario Workforce Priority) · Road to PR',
      description: 'Score your Expression of Interest for the Ontario Workforce Priority stream of the OINP under the 2026 rules (out of 132), and see recent OWP draw cut-offs.',
      heading: 'OINP points calculator',
    },
    breadcrumbHome: 'Home',
    otherLang: '中文版',
  },
};

export function pageMeta(lang, route) {
  const m = META[lang][route];
  return { ...m, url: pageUrl(lang, route), siteName: META[lang].siteName };
}

// schema.org data for a page, as one JSON-LD graph.
export function structuredData(lang, route) {
  const m = pageMeta(lang, route);
  const inLanguage = LOCALE[lang].html;
  const website = {
    '@type': 'WebSite',
    '@id': `${SITE_URL}#website`,
    name: META[lang].siteName,
    alternateName: META[lang === 'zh' ? 'en' : 'zh'].siteName,
    url: pageUrl(lang, 'home'),
    inLanguage,
  };
  if (route === 'home') return { '@context': 'https://schema.org', '@graph': [website] };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      website,
      {
        '@type': 'WebApplication',
        name: m.heading,
        url: m.url,
        description: m.description,
        inLanguage,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CAD' },
        isPartOf: { '@id': `${SITE_URL}#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: META[lang].breadcrumbHome, item: pageUrl(lang, 'home') },
          { '@type': 'ListItem', position: 2, name: m.heading, item: m.url },
        ],
      },
    ],
  };
}
