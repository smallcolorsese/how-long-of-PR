// Recent invitation rounds, for reference only. Update these lists when new draws are published.
// Sources: IRCC Express Entry rounds; ontario.ca "Invitations to apply to the OINP".

export const DATA_UPDATED = '2026-12-19';

export const EE_DRAWS = [
  { date: '2026-12-17', type: 'researchers', size: 500, crs: 518 },
  { date: '2026-12-16', type: 'french', size: 3000, crs: 424 },
  { date: '2026-12-09', type: 'cec', size: 6000, crs: 550 },
  { date: '2026-12-07', type: 'pnp', size: 717, crs: 688 },
  { date: '2026-11-26', type: 'stem', size: 600, crs: 547 },
  { date: '2026-11-23', type: 'pnp', size: 1999, crs: 673 },
  { date: '2026-10-28', type: 'transport', size: 150, crs: 477 },
  { date: '2026-10-01', type: 'trades', size: 3500, crs: 476 },
  { date: '2026-09-04', type: 'healthcare', size: 3500, crs: 475 },
];

export const OWP_DRAWS = [
  { date: '2026-12-01', type: 'general', teer: '0-3', size: 1798, score: 97 },
  { date: '2026-12-01', type: 'healthcare', teer: '0-3', size: 1019, score: 89 },
  { date: '2026-12-01', type: 'healthcare', teer: '4-5', size: 50, score: 83 },
  { date: '2026-12-01', type: 'francophone', teer: '0-3', size: 96, score: 92 },
  { date: '2026-12-01', type: 'francophone', teer: '4-5', size: 9, score: 75 },
];

export const SOURCES = [
  { key: 'srcCrs', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score/crs-criteria.html' },
  { key: 'srcEeRounds', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions/express-entry-rounds.html' },
  { key: 'srcOwp', url: 'https://www.ontario.ca/page/ontario-workforce-priority-stream' },
  { key: 'srcOinpUpdates', url: 'https://www.ontario.ca/page/2026-ontario-immigrant-nominee-program-updates' },
  { key: 'srcOinpItas', url: 'https://www.ontario.ca/page/invitations-apply-oinp' },
];
