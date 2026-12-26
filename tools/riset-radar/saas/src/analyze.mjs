import { Core } from './shared.mjs';

export function analyze(ads, now = Date.now()) {
  const groups = Core.groupVideos(ads), pages = new Map();
  groups.forEach((g) => g.ads.forEach((a) => pages.set(a.id, g.pages.length)));
  const rows = ads.map((a) => {
    const n = pages.get(a.id) || 1, { pts, why } = Core.score(a, n, now);
    return { ...a, pages: n, affiliate: Core.isAffiliate(a), days: Core.daysRunning(a.start, a.active ? null : a.end, now), pts, why };
  });
  const count = Object.fromEntries(['BOOST', 'MANDIRI', 'TOKO', 'SHOPEE', 'LAIN'].map((l) => [l, rows.filter((a) => a.label === l).length]));
  const videos = groups.filter((g) => g.pages.length >= 2).slice(0, 100).map((g) => ({ pages: g.pages, ids: g.ads.map((a) => a.id), firstStart: g.firstStart }));
  return { rows, videos, count };
}
