// Sumber data: Actor Apify yang membaca Meta Ad Library. Satu sesi riset = satu run, dengan batas biaya sendiri.
import { Core } from './shared.mjs';
import { cover, dhash, fetchThumb } from './gambar.mjs';

/** Akun Apify menolak (token salah, saldo atau batas bulanan habis): semua riset dijeda, bukan hanya yang ini. */
export class Paused extends Error {}
const BASE = process.env.APIFY_BASE || 'https://api.apify.com';
const ACTOR = (process.env.APIFY_ACTOR || 'apify/facebook-ads-scraper').replace('/', '~');
const USD_PER_1000 = +process.env.APIFY_USD_PER_1000 || 6; // sedikit di atas tarif termahal actor ini (US$5,80, Desember 2026)
const LIMIT_MS = 6 * 60000;
const DAY = 86400000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function searchUrl({ keyword, scope }) {
  const p = new URLSearchParams({ active_status: 'active', ad_type: 'all', country: 'ID', is_targeted_country: 'false', media_type: 'all', q: keyword, search_type: scope === 'shopee' ? 'page' : 'keyword_unordered' });
  if (scope === 'shopee') p.set('view_all_page_id', Core.SHOPEE_PAGE_ID);
  return `https://www.facebook.com/ads/library/?${p}`;
}

/** Panggil API Apify. Token hanya dikirim lewat header, supaya tidak pernah masuk ke alamat atau log. */
export async function call(path, { method = 'GET', body, token = process.env.APIFY_TOKEN, base = BASE, retryMs = 2000 } = {}) {
  if (!token) throw new Paused('APIFY_TOKEN belum diisi di server.');
  for (let i = 0; ; i++) {
    let r;
    try {
      r = await fetch(base + path, { method, headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(40000) });
      if (r.ok) return await r.json();
    } catch (e) {
      // GET aman diulang. POST tidak: run bisa saja sudah terbuat dan terhitung biayanya
      if (method !== 'GET' || i >= 3) throw new Error('Layanan data iklan tidak bisa dihubungi.', { cause: e });
    }
    if (r && !r.ok) {
      const e = (await r.json().catch(() => ({}))).error || {};
      if ([401, 402, 403].includes(r.status)) throw new Paused(`Apify menolak permintaan (${r.status} ${e.type || ''}).`.replace(' )', ')'));
      if (i >= 3 || (r.status !== 429 && (r.status < 500 || method !== 'GET'))) throw new Error(`Layanan data iklan menjawab galat (${r.status} ${e.type || ''}).`.replace(' )', ')'));
    }
    await sleep(retryMs * 2 ** i);
  }
}

// ---------- satu item Apify → satu iklan ----------
const obj = (x) => (x && typeof x === 'object' ? x : {});
const list = (x) => (Array.isArray(x) ? x.map(obj) : []);
const str = (...xs) => { const x = xs.find((v) => (typeof v === 'string' && v.trim()) || typeof v === 'number'); return x === undefined ? '' : String(x).trim(); };
const pageOf = (o) => { const p = obj(o); return { id: str(p.pageId, p.pageID, p.page_id), name: str(p.pageName, p.page_name), uri: str(p.pageProfileUri, p.page_profile_uri) }; };
const slugOf = (p) => Core.pageSlug(p.uri) || p.id;
const namedShopee = (p) => /^shopee( indonesia)?$/i.test(p.name);
const ownedByShopee = (p) => p.id === Core.SHOPEE_PAGE_ID || slugOf(p).toLowerCase() === 'shopeeid';
const day = (sec, iso) => { const t = typeof sec === 'number' && sec > 0 ? sec * 1000 : Date.parse(iso ?? ''); return Number.isFinite(t) ? Math.floor(t / DAY) * DAY : null; };
const fileOf = (u) => { try { return new URL(u).pathname.split('/').pop(); } catch { return ''; } };

export function toAd(item) {
  const s = obj(item?.snapshot), cards = list(s.cards), media = [...list(s.videos), ...cards];
  const id = str(item?.adArchiveID, item?.adArchiveId);
  if (!/^\d{12,20}$/.test(id)) return null;
  // Iklan kolaborasi menyebut dua halaman. Yang mana di `snapshot` dan yang mana di `brandedContent` tidak
  // didokumentasikan (kartunya sendiri bisa bernama "Shopee" tetapi menaut ke fanpage mitra), jadi mitranya
  // dicari: halaman pertama yang alamat atau id-nya bukan milik Shopee.
  const payer = pageOf(item), shown = pageOf(s), partner = pageOf(s.brandedContent);
  const byShopee = [payer, shown].some((p) => ownedByShopee(p) || namedShopee(p));
  const page = byShopee ? [shown, partner, payer].find((p) => !ownedByShopee(p) && (slugOf(p) || (p.name && !namedShopee(p)))) : { ...shown, id: shown.id || payer.id, name: shown.name || payer.name };
  const slug = page ? slugOf(page) || page.name : 'shopeeid', name = byShopee ? 'Shopee' : page.name;
  const mitra = byShopee && page ? [page, shown, partner].map((p) => p.name).find((n) => n && !/^shopee( indonesia)?$/i.test(n)) || '' : '';

  const links = [s.linkUrl, ...cards.map((c) => c.linkUrl)].map((u) => Core.unwrap(str(u))).filter(Boolean);
  const target = links.find((u) => Core.shopeeHost(Core.hostOf(u))) || links[0] || '';
  const video = media.map((m) => str(m.videoSdUrl, m.videoHdUrl)).find(Boolean) || '';
  const pick = (...keys) => media.concat(list(s.images)).map((m) => str(...keys.map((k) => m[k]))).find(Boolean) || '';
  const text = [s.body?.text, ...cards.map((c) => c.body), ...cards.map((c) => c.title), s.title].map((t) => str(obj(t).text, t)).find((t) => t && !t.includes('{{')) || '';
  return {
    id, name, slug, target: (/\/an_redir\b/.test(target) ? target : target.split('?')[0]).slice(0, 400), caption: mitra.slice(0, 120),
    label: Core.classify({ name, slug, linkHost: Core.hostOf(target) }),
    start: day(item.startDate, item.startDateFormatted), end: day(item.endDate, item.endDateFormatted), active: item.isActive !== false,
    type: video ? 'video' : 'gambar', file: fileOf(video), duration: 0, variants: Math.max(1, item.collationCount | 0),
    text: text.replace(/\s+/g, ' ').slice(0, 220), thumb: video ? pick('videoPreviewImageUrl') : pick('resizedImageUrl', 'originalImageUrl'),
    grup: str(item.collationId),
  };
}

/** Ad Library menampilkan iklan bermateri sama sebagai satu kartu; actor mengirimnya satu per satu. Gabungkan lagi. */
export function merge(ads) {
  const map = new Map();
  for (const { grup, ...a } of ads) {
    const k = grup ? grup + '|' + a.slug : a.id, b = map.get(k);
    if (!b) { map.set(k, { ad: a, n: 1 }); continue; }
    const first = (a.start ?? Infinity) < (b.ad.start ?? Infinity) ? a : b.ad;
    b.n++; b.ad = { ...first, active: a.active || b.ad.active, thumb: first.thumb || a.thumb || b.ad.thumb, variants: Math.max(a.variants, b.ad.variants, b.n) };
  }
  return [...map.values()].map((x) => x.ad);
}

/**
 * onProgress({ found, step, latest }) dipanggil tiap putaran; kembalikan false untuk membatalkan.
 * step: 'baca' (menerima iklan) atau 'cocok' (mengambil sampul, mencocokkan video).
 * Hasil: { ads, covers, found, note }. found = iklan yang diterima, yaitu yang dibayar ke Apify.
 */
export async function collect(job, { onProgress = async () => true, thumb = fetchThumb, wait = 3, limitMs = LIMIT_MS, ...api } = {}) {
  const usd = Math.max(0.01, (job.max_ads * USD_PER_1000) / 1000).toFixed(3);
  let run = (await call(`/v2/acts/${ACTOR}/runs?maxTotalChargeUsd=${usd}&timeout=${Math.ceil(limitMs / 1000)}`, { ...api, method: 'POST', body: { startUrls: [{ url: searchUrl(job) }], resultsLimit: job.max_ads, activeStatus: 'active' } })).data;
  const ads = new Map(), start = Date.now(), stop = () => call(`/v2/actor-runs/${run.id}/abort`, { ...api, method: 'POST' }).catch((e) => console.error('gagal menghentikan run', run.id, e.message));
  let offset = 0, problem = '', done = false, note = '';
  const take = async () => {
    const items = await call(`/v2/datasets/${run.defaultDatasetId}/items?format=json&offset=${offset}&limit=250`, api);
    offset += items.length;
    for (const it of items) {
      const a = toAd(it);
      if (a) ads.set(a.id, a); else if (it?.error) problem = `${it.error} ${it.errorDescription || ''}`.trim();
    }
    return items.length;
  };
  const cancelled = async () => { if (!done) await stop(); return { ads: [], note: 'dibatalkan', cancelled: true }; };
  try {
    while (!done) {
      run = (await call(`/v2/actor-runs/${run.id}?waitForFinish=${wait}`, api)).data;
      done = !['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING'].includes(run.status);
      await take();
      if (!done && Date.now() - start > limitMs) { await stop(); done = true; note = 'Berhenti di batas waktu 6 menit.'; }
      if ((await onProgress({ found: ads.size, step: ads.size || run.status !== 'READY' ? 'baca' : 'buka', latest: [...ads.values()].slice(-6).reverse() })) === false) return cancelled();
    }
    for (let i = 0; i < 3; i++) if (!(await take())) { if (ads.size) break; await sleep(Math.min(wait, 2) * 1000); } // isi dataset bisa menyusul beberapa detik
  } catch (e) { if (!done) await stop(); throw e; }

  if (!ads.size) {
    if (problem && !/no.?(items|results|ads|data)|empty|not.?found/i.test(problem)) throw new Error('Ad Library gagal dibaca: ' + problem.slice(0, 200));
    if (run.status !== 'SUCCEEDED' && !problem) throw new Error(`Pengambilan data berhenti sebelum ada iklan (${run.status}).`);
    return { ads: [], covers: new Map(), found: 0, note: '' };
  }
  if (run.status !== 'SUCCEEDED' && !note) note = 'Pengambilan data berhenti lebih awal, jadi hasilnya mungkin belum lengkap.';

  const rows = merge(ads.values()), covers = new Map(), jobs = rows.filter((a) => a.thumb);
  if (rows.length < ads.size) note += ` ${ads.size - rows.length} iklan dengan materi yang sama digabung sebagai variasi.`;
  let missed = 0;
  for (let i = 0; i < jobs.length; i += 6) {
    if ((await onProgress({ found: ads.size, step: 'cocok' })) === false) return cancelled();
    await Promise.all(jobs.slice(i, i + 6).map(async (a) => {
      try {
        const buf = await thumb(a.thumb);
        if (a.type === 'video') a.hash = await dhash(buf);
        covers.set(a.id, await cover(buf));
      } catch { missed++; }
    }));
  }
  if (missed) note += ` ${missed} sampul tidak bisa diambil.`;
  for (const a of rows) delete a.thumb;
  return { ads: rows, covers, found: ads.size, note: note.trim() };
}
