import { Core } from './shared.mjs';

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}

const LABELS = new Set(['BOOST', 'MANDIRI', 'TOKO', 'SHOPEE', 'LAIN']);
/** CSV dari ekstensi → iklan. Baris yang tidak sah dilewati. */
export function adsFromCsv(text, max = 1000) {
  const [head, ...rows] = parseCsv(text);
  const at = Object.fromEntries((head || []).map((h, i) => [h.trim(), i]));
  if (at.id === undefined || at.sidik === undefined) throw new Error('Ini bukan CSV Riset Radar versi 0.2 ke atas.');
  const ads = new Map();
  for (const r of rows) {
    const v = (k, n = 200) => String(r[at[k]] ?? '').replace(/^'(?=[=+\-@])/, '').slice(0, n);
    const id = v('id');
    if (!/^\d{12,20}$/.test(id) || !LABELS.has(v('label'))) continue;
    const start = /^\d{4}-\d\d-\d\d$/.test(v('mulai')) ? Date.parse(v('mulai')) : NaN;
    const hari = parseInt(v('hari_tayang'), 10), active = v('aktif') === 'ya';
    ads.set(id, {
      id, label: v('label'), name: v('fanpage'), slug: v('slug_mitra'), target: v('link_produk', 400), caption: v('judul_link', 120), text: v('teks', 220),
      start: Number.isFinite(start) ? start : null,
      end: !active && Number.isFinite(start) && Number.isFinite(hari) ? start + hari * 86400000 : null,
      active, type: v('tipe') === 'video' ? 'video' : 'gambar', file: v('file_video'),
      hash: /^[0-9a-f]{16}$/.test(v('sidik')) ? v('sidik') : '', duration: parseInt(v('durasi_dtk'), 10) || 0, variants: parseInt(v('variasi'), 10) || 1,
    });
    if (ads.size >= max) break;
  }
  return [...ads.values()];
}

export function toCsv(rows) {
  const cols = ['id', 'label', 'fanpage', 'slug_mitra', 'hari_tayang', 'mulai', 'aktif', 'jumlah_fanpage_video', 'variasi', 'durasi_dtk', 'link_produk', 'teks', 'link_iklan', 'tipe', 'file_video', 'sidik', 'judul_link'];
  const line = (a) => [a.id, a.label, a.name, a.slug, a.days, a.start == null ? '' : new Date(a.start).toISOString().slice(0, 10), a.active ? 'ya' : 'tidak', a.pages, a.variants, a.duration || '', a.target, a.text, adUrl(a.id), a.type, a.file, a.hash || '', a.caption];
  return '\ufeff' + [cols, ...rows.map(line)].map((r) => r.map(Core.csvCell).join(',')).join('\r\n');
}
export const adUrl = (id) => 'https://www.facebook.com/ads/library/?id=' + id;
