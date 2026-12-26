// Butuh Postgres: TEST_DATABASE_URL=postgres://... npm test. API Apify diganti server tiruan lokal dengan bentuk data dari contoh resminya.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright';
import sharp from 'sharp';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!/test/.test(process.env.DATABASE_URL || '')) throw new Error('TEST_DATABASE_URL harus menunjuk database tes');
const { migrate, pool, q, one } = await import('../src/db.mjs');
const { build } = await import('../src/web.mjs');
const { claim, run } = await import('../src/worker.mjs');
const { dhash, fetchThumb } = await import('../src/gambar.mjs');
const { call: panggil, merge, searchUrl, toAd } = await import('../src/apify.mjs');

const ORIGIN = 'http://localhost:3000';
const SHOPEE = '1542166686041969', TOKEN = 'token-rahasia-untuk-tes';
let app, apify, base, mode = 'ok', hits = [], putaran = 0;
const svg = (seed, size) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#fff"/>${Array.from({ length: 24 }, (_, i) => `<rect x="${(i * 97 * seed) % 600}" y="${(i * 53 + seed * 211) % 600}" width="150" height="110" fill="hsl(${(i * 47 * seed) % 360} 80% ${20 + ((i * seed * 13) % 60)}%)"/>`).join('')}</svg>`)).resize(size, size);
const THUMBS = { a1: await svg(1, 640).jpeg({ quality: 92 }).toBuffer(), a2: await svg(1, 360).jpeg({ quality: 45 }).toBuffer(), a3: await svg(1, 500).jpeg({ quality: 70 }).toBuffer(), b: await svg(5, 640).jpeg().toBuffer() };
const thumb = async (u) => THUMBS[new URL(u).pathname.slice(1, -4)];
const ago = (d) => new Date(Date.now() - d * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const vid = (img) => ({ videoHdUrl: `https://video.xx.fbcdn.net/o1/${img}_hd.mp4`, videoSdUrl: `https://video.xx.fbcdn.net/o1/${img}_sd.mp4`, videoPreviewImageUrl: `https://scontent.xx.fbcdn.net/${img}.jpg?sig=1` });
const page = (id, name, slug) => ({ pageId: id, pageName: name, pageProfileUri: `https://www.facebook.com/${slug}/` });
const item = (n, p, days, img, { payer = p, snapshot = {}, ...x } = {}) => ({
  pageID: payer.pageId, pageId: payer.pageId, pageName: payer.pageName, adArchiveID: String(100000000000000 + n), adArchiveId: String(100000000000000 + n), collationCount: null, collationId: 'k' + n,
  startDate: Math.floor((Date.now() - days * 864e5) / 1000), endDate: Math.floor(Date.now() / 1000), isActive: true, publisherPlatform: ['FACEBOOK'], ...x,
  snapshot: { ...p, brandedContent: null, caption: 'shopee.co.id', cards: [], images: [], videos: [vid(img)], body: { text: 'Tisu ' + n }, title: '', linkUrl: 'https://s.shopee.co.id/x' + n + '?utm=1', ...snapshot },
});
const EMAK = page('61550000000001', 'Racun Emak', 'racunemak');
const ITEMS = [
  item(1, EMAK, 45, 'a1', { payer: page(SHOPEE, 'Shopee', 'ShopeeID') }), item(2, page('2', 'Racun Jajan', 'racunjajan'), 20, 'a2'), item(3, page('3', 'Info Diskon', 'infodiskon'), 3, 'a3'),
  ...[4, 5, 6, 7].map((n) => item(n, page(String(n), 'Toko X', 'toko' + n), 1, 'b')),
];
const TOLAK = { token: [401, 'user-or-token-not-found'], saldo: [402, 'not-enough-usage-to-run-paid-actor'], galat: [500, 'internal-server-error'] };
/** Tiruan api.apify.com: run selesai pada putaran kedua, isi dataset datang bertahap. */
function tiruan(r, s) {
  const u = new URL(r.url, 'http://x'), kirim = (d, c = 200) => { s.statusCode = c; s.setHeader('content-type', 'application/json'); s.end(JSON.stringify(d)); };
  let body = ''; r.on('data', (d) => { body += d; }).on('end', () => {
    hits.push({ m: r.method, p: u.pathname, q: Object.fromEntries(u.searchParams), auth: r.headers.authorization, body: body && JSON.parse(body) });
    if (TOLAK[mode]) return kirim({ error: { type: TOLAK[mode][1], message: 'rahasia dalam' } }, TOLAK[mode][0]);
    const isi = mode === 'kosong' ? [] : mode === 'gagal' ? [{ url: 'x', error: 'request_failed', errorDescription: 'Status code 403' }] : ITEMS;
    if (r.method === 'POST' && u.pathname.endsWith('/runs')) { putaran = 0; return kirim({ data: { id: 'run1', status: 'READY', defaultDatasetId: 'ds1' } }, 201); }
    if (u.pathname.endsWith('/abort')) return kirim({ data: { id: 'run1', status: 'ABORTING' } });
    if (u.pathname.includes('/actor-runs/')) { putaran++; return setTimeout(() => kirim({ data: { id: 'run1', status: mode === 'lama' || putaran < 2 ? 'RUNNING' : 'SUCCEEDED', defaultDatasetId: 'ds1' } }), 60); }
    if (u.pathname.includes('/datasets/')) return kirim(isi.slice(+u.searchParams.get('offset'), putaran < 2 || mode === 'lama' ? 3 : undefined));
    return kirim({ error: { type: 'page-not-found' } }, 404);
  });
}

before(async () => {
  await migrate(); await q('truncate users cascade');
  app = await build({ publicUrl: ORIGIN, signup: true, loginLimit: 100, signupLimit: 100 });
  apify = http.createServer(tiruan); await new Promise((ok) => apify.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${apify.address().port}`;
});
after(async () => { await app.close(); apify.close(); await pool.end(); });

const call = (jar, method, url, payload, headers = {}) => app.inject({ method, url, payload, headers: { origin: ORIGIN, ...(jar ? { cookie: jar } : {}), ...headers } });
async function user(email) {
  const r = await call(null, 'POST', '/api/daftar', { email, password: 'sandi-panjang-1' });
  assert.equal(r.statusCode, 200, r.body);
  return `radar=${r.cookies[0].value}`;
}
const work = (o = {}) => claim().then((j) => run(j, { base, token: TOKEN, thumb, wait: 0.05, retryMs: 10, ...o }));

test('akun: sandi, origin, dan sesi login', async () => {
  const jar = await user('a@contoh.com');
  assert.equal((await call(null, 'POST', '/api/daftar', { email: 'A@contoh.com', password: 'sandi-panjang-1' })).statusCode, 409);
  assert.equal((await call(null, 'POST', '/api/masuk', { email: 'a@contoh.com', password: 'salah' })).statusCode, 401);
  assert.equal((await call(null, 'POST', '/api/masuk', { email: 'a@contoh.com', password: 'sandi-panjang-1' })).statusCode, 200);
  assert.equal((await call(null, 'GET', '/api/riset')).statusCode, 401);
  assert.equal((await call(jar, 'POST', '/api/riset', { keyword: 'tisu' }, { origin: 'https://jahat.com', 'sec-fetch-site': 'cross-site' })).statusCode, 403);
  await call(jar, 'POST', '/api/keluar', {});
  assert.equal((await call(jar, 'GET', '/api/saya')).statusCode, 401);
});

test('sesi riset mengambil iklan dari Apify dan hasilnya terpisah antar pengguna', async () => {
  const jar = await user('b@contoh.com'), lain = await user('c@contoh.com');
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: ' tisu ', maxAds: 60 })).json();
  assert.equal((await call(jar, 'GET', '/api/riset/' + id)).json().riset.posisi, 1);
  hits = []; await work();
  const [mulai] = hits, tujuan = new URL(mulai.body.startUrls[0].url);
  assert.deepEqual([mulai.m, mulai.p, mulai.body.resultsLimit, mulai.q.maxTotalChargeUsd], ['POST', '/v2/acts/apify~facebook-ads-scraper/runs', 60, '0.360'], 'batas jumlah dan biaya ikut dikirim');
  assert.deepEqual(['country', 'q', 'active_status'].map((k) => tujuan.searchParams.get(k)), ['ID', 'tisu', 'active']);
  assert.ok(hits.every((h) => h.auth === 'Bearer ' + TOKEN && !JSON.stringify([h.p, h.q, h.body]).includes(TOKEN)), 'token hanya di header');
  assert.equal(hits.filter((h) => h.m === 'POST').length, 1);
  const { riset, hasil } = (await call(jar, 'GET', '/api/riset/' + id)).json();
  assert.equal(riset.status, 'selesai', riset.note);
  assert.deepEqual([riset.found, hasil.rows.length], [7, 7]);
  assert.equal(hasil.count.BOOST, 1);
  const boost = hasil.rows.find((a) => a.label === 'BOOST');
  assert.deepEqual([boost.slug, boost.days, boost.pages, boost.caption], ['racunemak', 45, 3, 'Racun Emak']);
  assert.ok(hasil.videos.some((v) => v.pages.length === 3 && v.ids.length === 3));
  assert.ok(boost.kandidat && boost.sampul && boost.produk.startsWith('https://s.shopee.co.id/'));
  const sampul = await call(jar, 'GET', `/api/riset/${id}/sampul/${boost.id}`), ukuran = await sharp(sampul.rawPayload).metadata();
  assert.ok(ukuran.format === 'jpeg' && ukuran.width <= 270 && ukuran.height <= 360 && /private/.test(sampul.headers['cache-control']));
  for (const buruk of ['1', '999999999999999', "1' or 1=1"]) assert.equal((await call(jar, 'GET', `/api/riset/${id}/sampul/${encodeURIComponent(buruk)}`)).statusCode, 404, buruk);
  const { summary } = (await call(jar, 'GET', '/api/riset')).json()[0];
  assert.deepEqual([summary.kandidat, summary.videoSama, summary.sampul.length], [hasil.rows.filter((a) => a.kandidat).length, hasil.videos.length, 3]);
  for (const [m, u] of [['GET', ''], ['GET', '/sampul/' + boost.id], ['GET', '/unduh.csv'], ['POST', '/batal'], ['DELETE', '']]) assert.equal((await call(lain, m, `/api/riset/${id}${u}`, m === 'POST' ? {} : undefined)).statusCode, 404, m + u);
  // CSV yang diunduh bisa diimpor lagi dengan hasil sama
  const csv = (await call(jar, 'GET', `/api/riset/${id}/unduh.csv`)).body;
  const imp = (await call(jar, 'POST', '/api/riset/impor', { keyword: 'dari csv', csv })).json();
  const again = (await call(jar, 'GET', '/api/riset/' + imp.id)).json().hasil;
  assert.deepEqual(again.count, hasil.count);
  assert.equal(Math.max(...again.videos.map((v) => v.pages.length)), Math.max(...hasil.videos.map((v) => v.pages.length)));
});

test('kuota tahan klik bersamaan dan tidak bisa diakali dengan menghapus', async () => {
  const jar = await user('d@contoh.com');
  const rs = await Promise.all(Array.from({ length: 8 }, () => call(jar, 'POST', '/api/riset', { keyword: 'dress' })));
  assert.equal(rs.filter((r) => r.statusCode === 200).length, 3);
  await q(`update research set status = 'selesai', started_at = now(), finished_at = now() where status = 'antre'`);
  for (const r of rs.filter((r) => r.statusCode === 200)) assert.equal((await call(jar, 'DELETE', '/api/riset/' + r.json().id)).statusCode, 200);
  assert.equal((await call(jar, 'GET', '/api/riset')).json().length, 0);
  assert.equal((await call(jar, 'POST', '/api/riset', { keyword: 'dress' })).statusCode, 429);
});

test('batas iklan harian berlaku untuk seluruh server', async () => {
  await q(`delete from research`);
  const kecil = await build({ publicUrl: ORIGIN, signup: true, adsPerDay: 100 }), jar = await user('k@contoh.com'), lain = await user('l@contoh.com');
  const minta = (cookie, maxAds) => kecil.inject({ method: 'POST', url: '/api/riset', payload: { keyword: 'rak', maxAds }, headers: { origin: ORIGIN, cookie } });
  const rs = await Promise.all([minta(jar, 60), minta(lain, 60)]);
  assert.deepEqual(rs.map((r) => r.statusCode).sort(), [200, 503]);
  await q(`update research set status = 'selesai', found = 30, finished_at = now()`); // yang dihitung akhirnya iklan yang benar-benar diterima
  assert.equal((await minta(lain, 60)).statusCode, 200);
  await kecil.close(); await q(`delete from research`);
});

test('batal di tengah jalan menghentikan run di Apify', async () => {
  const jar = await user('e@contoh.com'); mode = 'lama'; hits = [];
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'rak' })).json();
  const p = work();
  for (let i = 0; i < 60 && !(await one('select found from research where id = $1', [id])).found; i++) await new Promise((r) => setTimeout(r, 50));
  const jalan = (await call(jar, 'GET', '/api/riset/' + id)).json().riset;
  assert.deepEqual([jalan.langkah, jalan.summary.baru.length, jalan.summary.baru[2].nama], ['baca', 3, 'Racun Emak'], 'iklan yang baru masuk terlihat selagi berjalan');
  await call(jar, 'POST', `/api/riset/${id}/batal`, {});
  await p; mode = 'ok';
  assert.equal(hits.filter((h) => h.p === '/v2/actor-runs/run1/abort').length, 1);
  assert.equal((await one('select status from research where id = $1', [id])).status, 'dibatalkan');
  assert.equal((await one('select count(*)::int n from ads where research_id = $1', [id])).n, 0);
});

test('lewat batas waktu: run dihentikan, iklan yang sudah diterima disimpan', async () => {
  const jar = await user('m@contoh.com'); mode = 'lama'; hits = [];
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'rak' })).json();
  await work({ limitMs: 200 }); mode = 'ok';
  const { riset, hasil } = (await call(jar, 'GET', '/api/riset/' + id)).json();
  assert.deepEqual([riset.status, hasil.rows.length], ['selesai', 3]); assert.match(riset.note, /batas waktu/);
  assert.equal(hits.filter((h) => h.p.endsWith('/abort')).length, 1);
});

test('tanpa hasil berbeda dengan gagal membaca', async () => {
  const jar = await user('f@contoh.com');
  for (const [m, status] of [['kosong', 'selesai'], ['gagal', 'gagal'], ['galat', 'gagal']]) {
    mode = m; hits = []; const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'zzzz' })).json(); await work();
    assert.equal((await call(jar, 'GET', '/api/riset/' + id)).json().riset.status, status, m);
    if (m === 'galat') assert.equal(hits.length, 1, 'memulai run tidak diulang, supaya tidak terbayar dua kali');
  }
  mode = 'ok';
});

test('token salah atau saldo habis: riset dijeda, kuota tidak terpakai', async () => {
  const jar = await user('g@contoh.com');
  for (const [m, kode] of [['token', /401/], ['saldo', /402/]]) {
    mode = m; await q(`delete from research`);
    const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'tisu' })).json();
    await work(); mode = 'ok';
    const { riset } = (await call(jar, 'GET', '/api/riset/' + id)).json();
    assert.equal(riset.status, 'diblokir'); assert.match(riset.note, kode);
    const lagi = await call(jar, 'POST', '/api/riset', { keyword: 'tisu' });
    assert.equal(lagi.statusCode, 503); assert.match(lagi.json().error, /WIB/);
    assert.equal((await call(jar, 'GET', '/api/saya')).json().terpakai, 0);
  }
  await q(`delete from research`);
  await assert.rejects(panggil('/v2/users/me/limits', { base, token: '' }), /APIFY_TOKEN/);
});

test('iklan kolaborasi dikenali di mana pun Apify menaruh halaman mitranya', () => {
  const shopee = page(SHOPEE, 'Shopee', 'ShopeeID'), cek = (it) => { const a = toAd(it); return [a.label, a.slug, a.caption]; };
  assert.deepEqual(cek(item(1, EMAK, 1, 'a', { payer: shopee })), ['BOOST', 'racunemak', 'Racun Emak']);
  assert.deepEqual(cek(item(1, shopee, 1, 'a', { snapshot: { brandedContent: { pageName: 'Racun Emak', pageProfileUri: 'https://www.facebook.com/racunemak' } } })), ['BOOST', 'racunemak', 'Racun Emak']);
  assert.deepEqual(cek(item(1, page('61550000000001', 'Shopee', 'racunemak'), 1, 'a', { payer: shopee })), ['BOOST', 'racunemak', ''], 'nama Shopee, tautan ke fanpage mitra');
  assert.deepEqual(cek(item(1, shopee, 1, 'a')), ['SHOPEE', 'shopeeid', '']);
  assert.equal(cek(item(1, page('9', 'Shopee Racun Murah', 'shopeeracunmurah'), 1, 'a'))[0], 'MANDIRI');
  assert.equal(cek(item(1, page('9', 'Toko', 'toko'), 1, 'a', { snapshot: { linkUrl: 'https://tokosaya.com/x' } }))[0], 'LAIN');
});

test('data Apify yang bolong tidak merusak hasil', () => {
  for (const x of [null, {}, { adArchiveID: 'abc' }, { error: 'x' }]) assert.equal(toAd(x), null);
  const a = toAd({ adArchiveID: 100000000000001, snapshot: null });
  assert.deepEqual([a.type, a.start, a.variants, a.thumb, a.target], ['gambar', null, 1, '', '']);
  const katalog = toAd(item(1, EMAK, 1, 'a', { snapshot: { videos: [], body: { text: '{{product.brand}}' }, linkUrl: null, cards: [{ ...vid('kartu'), body: 'Teks kartu', linkUrl: 'https://s.shopee.co.id/k' }] } }));
  assert.deepEqual([katalog.type, katalog.text, katalog.target, katalog.file], ['video', 'Teks kartu', 'https://s.shopee.co.id/k', 'kartu_sd.mp4']);
  const sama = merge([toAd(item(1, EMAK, 9, 'a', { collationId: 'x', collationCount: 4 })), toAd(item(2, EMAK, 12, 'a', { collationId: 'x' })), toAd(item(3, page('3', 'Lain', 'lain'), 1, 'a', { collationId: 'x' }))]);
  assert.deepEqual(sama.map((b) => [b.id.slice(-1), b.variants]), [['2', 4], ['3', 1]], 'tanggal tayang tertua yang dipakai, fanpage lain tidak ikut tergabung');
  assert.equal(new URL(searchUrl({ keyword: 'a', scope: 'shopee' })).searchParams.get('view_all_page_id'), SHOPEE);
});

test('sidik jari dan batas alamat thumbnail', async () => {
  assert.equal(await dhash(await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } }).png().toBuffer()), '');
  for (const u of ['http://video.fbcdn.net/a.jpg', 'https://fbcdn.net.jahat.com/a.jpg', 'https://169.254.169.254/x']) await assert.rejects(fetchThumb(u), /tidak diizinkan/);
});

test('link produk dari CSV orang lain hanya diteruskan bila https ke Shopee', async () => {
  const jar = await user('j@contoh.com');
  const target = ['javascript:alert(1)//shopee.co.id', 'https://shopee.co.id.jahat.com/x', 'http://s.shopee.co.id/x', 'https://s.shopee.co.id/abc'];
  const csv = ['id,label,fanpage,mulai,aktif,link_produk,teks,sidik', ...target.map((t, i) => `10000000000000${i},MANDIRI,Hal ${i},2026-01-01,ya,${t},tes,`)].join('\n');
  const { id } = (await call(jar, 'POST', '/api/riset/impor', { keyword: 'link', csv })).json();
  const { rows } = (await call(jar, 'GET', '/api/riset/' + id)).json().hasil;
  assert.deepEqual(rows.map((a) => a.produk).filter(Boolean), ['https://s.shopee.co.id/abc']);
});

test('berkas statis: tipe, cache, dan ZIP ekstensi', async () => {
  const get = (url, headers) => app.inject({ url, headers });
  const css = await get('/app.css'), font = await get('/fonts/plus-jakarta-sans-latin.woff2'), zip = await get('/ekstensi/riset-radar.zip');
  assert.match(css.headers['content-type'], /text\/css/); assert.equal((await get('/app.css', { 'if-none-match': css.headers.etag })).statusCode, 304);
  assert.match(font.headers['cache-control'], /immutable/); assert.match(css.headers['content-security-policy'], /font-src 'self'/);
  assert.equal(zip.rawPayload.subarray(0, 2).toString(), 'PK');
  for (const f of ['manifest.json', 'core.js', 'reader.js', 'content.js', 'background.js']) assert.ok(zip.rawPayload.includes('riset-radar/' + f), f);
  for (const f of ['/src/web.mjs', '/../src/web.mjs', '/%2e%2e/package.json']) assert.equal((await get(f)).statusCode, 404, f);
});

test('antarmuka di layar HP: daftar, riset, baca hasil, hapus', async () => {
  await q(`delete from research`);
  const base = await app.listen({ host: '127.0.0.1', port: 0 }), browser = await chromium.launch(), galat = [];
  try {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => galat.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/status of 401/.test(m.text())) galat.push(m.text()); }); // termasuk pelanggaran CSP
    const pas = async (layar) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), layar + ' melebar');
    await p.goto(base);
    await p.getByRole('button', { name: 'Buat akun' }).click();
    await p.getByLabel('Email').fill('ui@contoh.com'); await p.getByLabel('Sandi', { exact: true }).fill('sandi-panjang-1'); await pas('masuk');
    await p.keyboard.press('Enter');
    await p.getByText('Belum ada riset.').waitFor(); await pas('beranda');
    await p.getByLabel('Produk apa yang mau diriset?').fill('tisu'); await p.keyboard.press('Enter');
    await p.getByText('Sebentar lagi mulai').waitFor(); await pas('antre');
    const kerja = work({ wait: 0.7, thumb: async (u) => { await new Promise((r) => setTimeout(r, 1500)); return thumb(u); } });
    await p.waitForFunction(() => +document.querySelector('.radar strong')?.textContent > 0); await p.getByText('Baru masuk').waitFor(); await p.locator('.masukan li').first().waitFor(); await pas('berjalan');
    await p.locator('.iklan').first().waitFor(); await kerja; await pas('hasil');
    await p.waitForFunction(() => document.querySelector('.sampul img')?.naturalWidth > 0);
    assert.match(await p.locator('.iklan').first().innerText(), /Boost Shopee[\s\S]*Racun Emak[\s\S]*Skor 6\/8[\s\S]*45 hari/);
    await p.getByRole('link', { name: 'Video sama' }).click(); await p.reload(); await p.locator('.grup').first().waitFor();
    assert.deepEqual(await p.locator('.grup').evaluateAll((g) => g.map((x) => x.querySelectorAll('tbody tr').length)), [4, 3], 'pilihan tampilan bertahan setelah dimuat ulang'); await pas('video');
    await p.getByRole('button', { name: 'Hapus riset' }).click(); await p.getByRole('dialog').getByRole('button', { name: 'Hapus riset' }).click();
    await p.getByText('Belum ada riset.').waitFor();
    assert.deepEqual(galat, []);
  } finally { await browser.close(); }
});
