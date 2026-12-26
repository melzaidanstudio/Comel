// Butuh Postgres: TEST_DATABASE_URL=postgres://... npm test. Ad Library diganti server tiruan lokal.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!/test/.test(process.env.DATABASE_URL || '')) throw new Error('TEST_DATABASE_URL harus menunjuk database tes');
const { migrate, pool, q, one } = await import('../src/db.mjs');
const { build } = await import('../src/web.mjs');
const { claim, run } = await import('../src/worker.mjs');
const { dhash, fetchThumb } = await import('../src/collect.mjs');

const ORIGIN = 'http://localhost:3000';
let app, adlib, origin, mode = 'ok', hits = 0;
const svg = (seed, size) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#fff"/>${Array.from({ length: 24 }, (_, i) => `<rect x="${(i * 97 * seed) % 600}" y="${(i * 53 + seed * 211) % 600}" width="150" height="110" fill="hsl(${(i * 47 * seed) % 360} 80% ${20 + ((i * seed * 13) % 60)}%)"/>`).join('')}</svg>`)).resize(size, size);
const THUMBS = { a1: await svg(1, 640).jpeg({ quality: 92 }).toBuffer(), a2: await svg(1, 360).jpeg({ quality: 45 }).toBuffer(), a3: await svg(1, 500).jpeg({ quality: 70 }).toBuffer(), b: await svg(5, 640).jpeg().toBuffer() };
const thumb = async (u) => THUMBS[new URL(u).pathname.slice(1, -4)];
const ago = (d) => new Date(Date.now() - d * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const card = (n, name, slug, days, img) => `<div class="card"><div>Active</div><div><span>Library ID: ${100000000000000 + n}</span></div><div><span>Started running on ${ago(days)}</span></div><div>See ad details</div>
<div><a href="https://www.facebook.com/${slug}/"><span>${name}</span></a><div><span>Sponsored</span></div></div><div>Tisu ${n}</div><video poster="https://video.fbcdn.net/${img}.jpg" width="100" height="100"></video><div>0:00 / 0:15</div>
<a href="https://l.facebook.com/l.php?u=${encodeURIComponent('https://s.shopee.co.id/x' + n)}">Shop now</a></div>`;
const PAGE = `<!doctype html><style>.card{height:420px;width:300px}</style><div><div id="g">${card(1, 'Shopee', 'racunemak', 45, 'a1')}${card(2, 'Racun Jajan', 'racunjajan', 20, 'a2')}${card(3, 'Info Diskon', 'infodiskon', 3, 'a3')}</div></div>
<script>let n=3;document.querySelectorAll('video').forEach(v=>v.addEventListener('error',()=>v.replaceWith('Sorry, having trouble playing this video.')));document.querySelectorAll('video').forEach(v=>{v.src='/video.mp4'});function more(){if(n<7){n++;const t=document.createElement('template');t.innerHTML=${JSON.stringify(card(9, 'Toko X', 'tokoX', 1, 'b')).replaceAll('</', '<\\/')}.replaceAll('100000000000009',String(100000000000000+n)).replaceAll('tokoX','toko'+n);document.getElementById('g').append(t.content)}}</script><div role="button" onclick="more()">See more</div>`;

before(async () => {
  await migrate(); await q('truncate users cascade');
  app = await build({ publicUrl: ORIGIN, signup: true, loginLimit: 100, signupLimit: 100 });
  adlib = http.createServer((r, s) => { hits++; s.setHeader('content-type', 'text/html'); if (mode === 'blokir') { s.statusCode = 403; return s.end('<title>Ad Library</title>Log in'); } if (mode === 'muat-ulang' && !/ok=1/.test(r.headers.cookie || '')) { s.statusCode = 403; return s.end('<script>document.cookie="ok=1";setTimeout(()=>location.reload(),300)</script>'); } if (mode === 'kosong') return s.end('No ads match your search criteria'); s.end(PAGE); });
  await new Promise((ok) => adlib.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${adlib.address().port}`;
});
after(async () => { await app.close(); adlib.close(); await pool.end(); });

const call = (jar, method, url, payload, headers = {}) => app.inject({ method, url, payload, headers: { origin: ORIGIN, ...(jar ? { cookie: jar } : {}), ...headers } });
async function user(email) {
  const r = await call(null, 'POST', '/api/daftar', { email, password: 'sandi-panjang-1' });
  assert.equal(r.statusCode, 200, r.body);
  return `radar=${r.cookies[0].value}`;
}
const work = (o = {}) => claim().then((j) => run(j, { origin, thumb, pause: 150, firstWait: 1500, ...o }));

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

test('sesi riset memakai browser headless dan hasilnya terpisah antar pengguna', async () => {
  const jar = await user('b@contoh.com'), lain = await user('c@contoh.com');
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: ' tisu ', maxAds: 60 })).json();
  assert.equal((await call(jar, 'GET', '/api/riset/' + id)).json().riset.posisi, 1);
  await work();
  const { riset, hasil } = (await call(jar, 'GET', '/api/riset/' + id)).json();
  assert.equal(riset.status, 'selesai', riset.note);
  assert.ok(hasil.rows.length >= 6, 'iklan tambahan dimuat dengan menggulir: ' + hasil.rows.length);
  assert.equal(hasil.count.BOOST, 1);
  const boost = hasil.rows.find((a) => a.label === 'BOOST');
  assert.deepEqual([boost.slug, boost.days, boost.pages], ['racunemak', 45, 3]);
  assert.ok(hasil.videos.some((v) => v.pages.length === 3 && v.ids.length === 3));
  const shot = await call(jar, 'GET', `/api/riset/${id}/layar.jpg`);
  assert.deepEqual([...shot.rawPayload.subarray(0, 2)], [0xff, 0xd8]);
  for (const [m, u] of [['GET', ''], ['GET', '/layar.jpg'], ['GET', '/unduh.csv'], ['POST', '/batal'], ['DELETE', '']]) assert.equal((await call(lain, m, `/api/riset/${id}${u}`, m === 'POST' ? {} : undefined)).statusCode, 404, m + u);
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

test('batal di tengah jalan menghentikan browser', async () => {
  const jar = await user('e@contoh.com');
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'rak' })).json();
  const p = work({ pause: 1500 });
  for (let i = 0; i < 60 && !(await one('select found from research where id = $1', [id])).found; i++) await new Promise((r) => setTimeout(r, 200));
  await call(jar, 'POST', `/api/riset/${id}/batal`, {});
  await p;
  assert.equal((await one('select status from research where id = $1', [id])).status, 'dibatalkan');
  assert.equal((await one('select count(*)::int n from ads where research_id = $1', [id])).n, 0);
});

test('tanpa hasil bukan berarti diblokir', async () => {
  const jar = await user('f@contoh.com'); mode = 'kosong';
  await q(`delete from research where source = 'browser'`); // sisa tes kuota juga berisi 0 iklan
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'zzzz' })).json();
  await work(); mode = 'ok';
  assert.equal((await call(jar, 'GET', '/api/riset/' + id)).json().riset.status, 'selesai');
});

test('tiga sesi kosong berturut-turut dianggap dibatasi', async () => {
  const jar = await user('i@contoh.com'); let id; mode = 'kosong';
  await q(`delete from research where source = 'browser'`);
  for (let i = 0; i < 3; i++) { ({ id } = (await call(jar, 'POST', '/api/riset', { keyword: 'zz' + i })).json()); await work(); }
  mode = 'ok';
  assert.equal((await one('select status from research where id = $1', [id])).status, 'diblokir');
  await q(`delete from research where source = 'browser'`); // buka jeda untuk tes berikutnya
});

test('403 pertama yang memuat ulang sendiri tetap terbaca', async () => {
  const jar = await user('h@contoh.com'); mode = 'muat-ulang';
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'tisu' })).json();
  await work({ firstWait: 6000 }); mode = 'ok';
  const { riset } = (await call(jar, 'GET', '/api/riset/' + id)).json();
  assert.equal(riset.status, 'selesai', riset.note); assert.ok(riset.found >= 6);
});

test('ditolak Facebook: lapor sekali, tidak mengulang, kuota tidak terpakai', async () => {
  const jar = await user('g@contoh.com'); mode = 'blokir'; hits = 0;
  const { id } = (await call(jar, 'POST', '/api/riset', { keyword: 'tisu' })).json();
  await work(); mode = 'ok';
  const { riset } = (await call(jar, 'GET', '/api/riset/' + id)).json();
  assert.equal(riset.status, 'diblokir'); assert.match(riset.note, /403/); assert.equal(hits, 1);
  const lagi = await call(jar, 'POST', '/api/riset', { keyword: 'tisu' });
  assert.equal(lagi.statusCode, 503); assert.match(lagi.json().error, /WIB/);
  assert.equal((await call(jar, 'GET', '/api/saya')).json().terpakai, 0);
});

test('sidik jari dan batas alamat thumbnail', async () => {
  assert.equal(await dhash(await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } }).png().toBuffer()), '');
  for (const u of ['http://video.fbcdn.net/a.jpg', 'https://fbcdn.net.jahat.com/a.jpg', 'https://169.254.169.254/x']) await assert.rejects(fetchThumb(u), /tidak diizinkan/);
});
