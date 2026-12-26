// Satu sesi riset = satu browser headless. Membuka Ad Library tanpa login, menggulir pelan, membaca kartu.
// Kalau Facebook menolak, berhenti dan laporkan. Tidak ada penyamaran, proxy bergilir, atau pemecahan captcha.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { BROWSER_SRC, Core } from './shared.mjs';

export class Blocked extends Error {}
const ORIGIN = process.env.ADLIB_ORIGIN || 'https://www.facebook.com';
const LIMIT_MS = 6 * 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function searchUrl({ keyword, scope }, origin = ORIGIN) {
  const p = new URLSearchParams({ active_status: 'active', ad_type: 'all', country: 'ID', is_targeted_country: 'false', media_type: 'all', q: keyword, search_type: scope === 'shopee' ? 'page' : 'keyword_unordered' });
  if (scope === 'shopee') p.set('view_all_page_id', Core.SHOPEE_PAGE_ID);
  return `${origin}/ads/library/?${p}`;
}

const PIXELS = { limitInputPixels: 40e6 };
/** Sampul kecil (±10 KB) untuk ditampilkan di hasil. Selalu dikodekan ulang, tidak pernah meneruskan berkas asli. */
export const cover = (buf) => sharp(buf, PIXELS).rotate().resize(270, 360, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 70, mozjpeg: true }).toBuffer();

/** Sidik jari thumbnail (dHash 64 bit), sama dengan background.js di ekstensi. */
export async function dhash(buf) {
  const px = await sharp(buf, PIXELS).flatten({ background: '#000' }).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  if (Math.max(...px) - Math.min(...px) < 16) return '';
  let hex = '';
  for (let y = 0; y < 8; y++) {
    let b = 0;
    for (let x = 0; x < 8; x++) b = (b << 1) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0);
    hex += b.toString(16).padStart(2, '0');
  }
  return hex;
}
export async function fetchThumb(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.fbcdn.net')) throw new Error('host thumbnail tidak diizinkan');
  const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok || +(r.headers.get('content-length') || 0) > 5e6) throw new Error('thumbnail gagal');
  return Buffer.from(await r.arrayBuffer());
}

/**
 * onProgress({ found, screenshot, step }) dipanggil tiap putaran; kembalikan false untuk membatalkan.
 * step: 'baca' (menggulir dan membaca) atau 'cocok' (mengambil sampul, mencocokkan video).
 * Hasil: { ads, covers, note }.
 */
export async function collect(job, { onProgress = async () => true, origin = ORIGIN, thumb = fetchThumb, pause = 2500, firstWait = 25000 } = {}) {
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } });
    await ctx.route('**/*', (r) => (r.request().resourceType() === 'media' ? r.abort() : r.continue())); // video tidak diunduh
    await ctx.addInitScript(BROWSER_SRC); // ikut dimuat ulang bila halaman berpindah
    // video sengaja tidak dimuat; tahan event error-nya supaya pemutar (dan sampulnya) tetap tampil untuk dibaca
    await ctx.addInitScript(() => addEventListener('error', (e) => { if (e.target instanceof HTMLVideoElement || e.target instanceof HTMLSourceElement) e.stopImmediatePropagation(); }, true));
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    const shot = () => page.screenshot({ type: 'jpeg', quality: 45 }).catch(() => null);
    // halaman pertama bisa berstatus 403 lalu memuat ulang sendiri: yang dinilai respons dokumen TERAKHIR
    let code = 0;
    page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) code = r.status(); });
    const steady = async (fn, arg) => { // ulangi bila halaman sedang berpindah
      for (let i = 0; ; i++) try { return await page.evaluate(fn, arg); } catch (e) { if (i >= 4 || !/context was destroyed|navigation/i.test(e.message)) throw e; await page.waitForLoadState('domcontentloaded').catch(() => {}); await sleep(500); }
    };
    await page.goto(searchUrl(job, origin), { waitUntil: 'domcontentloaded', timeout: 60000 });

    const read = () => steady((vp) => globalThis.RadarReader.readAll(vp).map((r) => r.ad), job.scope === 'shopee' ? Core.SHOPEE_PAGE_ID : '');
    const ads = new Map();
    const take = async () => { for (const a of await read()) if (ads.size < job.max_ads && !ads.has(a.id)) ads.set(a.id, a); };

    const start = Date.now();
    while (!ads.size && Date.now() - start < firstWait) { await take(); if (!ads.size) await sleep(1000); }
    if (!ads.size) {
      await onProgress({ found: 0, screenshot: await shot() });
      const text = await steady(() => document.body.innerText);
      const wall = await steady(() => !!document.querySelector('input[name="pass"], iframe[src*="captcha"]'));
      // saat membatasi server, Facebook juga bisa menjawab "No ads match" dengan status 4xx: itu bukan hasil kosong
      if (code >= 400 || wall) throw new Blocked(`Facebook menolak atau membatasi browser server ini (status ${code || '?'}${wall ? ', diminta login' : ''}).`);
      if (/No ads match|(^|[^\d.,])0 results|Tidak ada iklan yang cocok/i.test(text)) return { ads: [], note: '' };
      throw new Error('Halaman terbuka tetapi tidak ada kartu iklan yang terbaca. Mungkin tampilan Ad Library berubah.');
    }

    let stall = 0, note = '';
    while (true) {
      if ((await onProgress({ found: ads.size, screenshot: await shot(), step: 'baca' })) === false) return { ads: [], note: 'dibatalkan', cancelled: true };
      if (ads.size >= job.max_ads) break;
      if (Date.now() - start > LIMIT_MS) { note = 'Berhenti di batas waktu 6 menit.'; break; }
      const before = ads.size;
      await steady(() => {
        window.scrollTo(0, document.body.scrollHeight);
        // tombol "See more" di bawah daftar (bukan yang ada di teks iklan)
        const b = [...document.querySelectorAll('a,[role="button"]')].filter((e) => /^(See more|Lihat selengkapnya)$/i.test(e.innerText.trim()));
        const last = b.sort((x, y) => y.getBoundingClientRect().top - x.getBoundingClientRect().top)[0];
        const cards = RadarReader.idNodes();
        if (last && cards.length && last.getBoundingClientRect().top > cards.at(-1).getBoundingClientRect().top) last.click();
      });
      await sleep(pause);
      await take();
      stall = ads.size === before ? stall + 1 : 0;
      if (stall >= 4) { note = 'Tidak ada iklan tambahan setelah digulir.'; break; }
    }

    const list = [...ads.values()];
    const jobs = list.filter((a) => a.thumb), covers = new Map();
    let missed = 0;
    for (let i = 0; i < jobs.length; i += 4) {
      if ((await onProgress({ found: ads.size, step: 'cocok' })) === false) return { ads: [], note: 'dibatalkan', cancelled: true };
      await Promise.all(jobs.slice(i, i + 4).map(async (a) => {
        try {
          const buf = await thumb(a.thumb);
          if (a.type === 'video') a.hash = await dhash(buf);
          covers.set(a.id, await cover(buf));
        } catch { missed++; }
      }));
    }
    if (missed) note += ` ${missed} sampul tidak bisa diambil.`;
    for (const a of list) delete a.thumb;
    return { ads: list, covers, note: note.trim() };
  } finally { await browser.close(); }
}
