import { Core } from './shared.mjs';

/** Link produk hanya bila benar-benar https ke Shopee: isinya berasal dari iklan atau CSV orang lain. */
function productUrl(target) {
  try { const u = new URL(target); return u.protocol === 'https:' && Core.shopeeHost(u.hostname) ? u.href : ''; } catch { return ''; }
}
export const byScore = (a, b) => b.pts - a.pts || (b.days ?? -1) - (a.days ?? -1);

export function analyze(ads, now = Date.now()) {
  const groups = Core.groupVideos(ads), pages = new Map();
  groups.forEach((g) => g.ads.forEach((a) => pages.set(a.id, g.pages.length)));
  const rows = ads.map((a) => {
    const n = pages.get(a.id) || 1, { pts } = Core.score(a, n, now);
    return { ...a, pages: n, days: Core.daysRunning(a.start, a.active ? null : a.end, now), pts, kandidat: Core.isAffiliate(a) && pts >= 2, produk: productUrl(a.target) };
  }).sort(byScore);
  const count = Object.fromEntries(['BOOST', 'MANDIRI', 'TOKO', 'SHOPEE', 'LAIN'].map((l) => [l, rows.filter((a) => a.label === l).length]));
  const videos = groups.filter((g) => g.pages.length >= 2).slice(0, 100).map((g) => ({ pages: g.pages, ids: g.ads.map((a) => a.id), firstStart: g.firstStart }));
  return { rows, videos, count };
}

/** Ringkasan untuk daftar riset. Tanggalnya yang disimpan, supaya jumlah harinya tetap benar besok. */
export function summarize({ rows, videos }) {
  const top = rows.filter((a) => a.kandidat), starts = top.map((a) => a.start).filter((t) => t != null);
  return {
    kandidat: top.length, videoSama: videos.length, sejak: starts.length ? Math.min(...starts) : null,
    sampul: [...new Set([...top, ...rows].filter((a) => a.sampul).map((a) => a.id))].slice(0, 3),
  };
}
