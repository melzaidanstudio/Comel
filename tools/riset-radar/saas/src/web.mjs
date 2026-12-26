import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { blockedUntil, migrate, one, pool, q, saveAds } from './db.mjs';
import { closeLogin, DAYS, hashPassword, limiter, login, openLogin, PLANS, userOf } from './auth.mjs';
import { analyze, summarize } from './analyze.mjs';
import { adsFromCsv, toCsv } from './csv.mjs';
import { EXTENSION } from './shared.mjs';
import { zip } from './zip.mjs';

// ---------- berkas statis: dibaca sekali saat mulai, dilayani dari memori ----------
const PUBLIC = new URL('../public/', import.meta.url);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip' };
const asset = (name, body) => ({ body, type: TYPES[extname(name)], etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`, cache: name.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'no-cache' });
const assets = new Map(readdirSync(PUBLIC, { recursive: true }).filter((p) => TYPES[extname(p)]).map((p) => ['/' + p, asset(p, readFileSync(new URL(p, PUBLIC)))]));
assets.set('/ekstensi/riset-radar.zip', asset('riset-radar.zip', zip(EXTENSION)));
const serve = (f) => (req, rep) => {
  rep.headers({ 'cache-control': f.cache, etag: f.etag }).type(f.type);
  return req.headers['if-none-match'] === f.etag ? rep.code(304).send() : rep.send(f.body);
};

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/;
// selama berjalan, note berisi langkah kerja dan summary berisi iklan yang baru masuk (lihat worker.mjs)
const COLS = `id, keyword, scope, source, max_ads, status, found, summary, created_at, finished_at,
  case when status = 'berjalan' then '' else note end as note, case when status = 'berjalan' then note end as langkah,
  greatest(0, floor(extract(epoch from now() - started_at)))::int as detik`;

class Bad extends Error { constructor(msg, statusCode = 400) { super(msg); this.statusCode = statusCode; } }

export async function build({ publicUrl = process.env.PUBLIC_URL || 'http://localhost:3000', signup = process.env.ALLOW_SIGNUP !== 'false', loginLimit = 10, signupLimit = 5, adsPerDay = +(process.env.MAX_ADS_PER_DAY || 1000) } = {}) {
  const origin = new URL(publicUrl).origin, secure = origin.startsWith('https:');
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', trustProxy: 1, bodyLimit: 3 * 1024 * 1024 });
  await app.register(cookie);
  const tryLogin = limiter(loginLimit, 15 * 60000), trySignup = limiter(signupLimit, 60 * 60000);
  const NAME = secure ? '__Host-radar' : 'radar';
  // tanpa nilai balik: reply Fastify bersifat thenable, meng-await-nya membuat permintaan menggantung
  const setLogin = async (rep, id) => { rep.setCookie(NAME, await openLogin(id), { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: DAYS * 86400 }); };

  app.addHook('onRequest', async (req, rep) => {
    rep.headers({
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'cache-control': 'no-store',
    });
    // CSRF: semua perubahan harus datang dari situs ini (Sec-Fetch-Site diisi browser, tidak bisa dipalsukan halaman lain)
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== origin && req.headers['sec-fetch-site'] !== 'same-origin') throw new Bad('Permintaan ditolak: asal tidak cocok.', 403);
    if (req.url.startsWith('/api/') && !/^\/api\/(masuk|daftar|info)$/.test(req.routeOptions?.url || '')) {
      req.user = await userOf(req.cookies[NAME]);
      if (!req.user) throw new Bad('Sesi login habis. Masuk lagi.', 401);
    }
  });
  app.setErrorHandler((e, req, rep) => {
    const code = e.statusCode || 500, hide = code >= 500 && !(e instanceof Bad);
    if (hide) req.log.error(e);
    rep.code(code).send({ error: hide ? 'Ada kesalahan di server. Coba lagi.' : e.message });
  });

  for (const [path, f] of assets) app.get(path, serve(f));
  for (const page of ['/', '/riset/:id']) app.get(page, serve(assets.get('/index.html')));
  app.get('/sehat', async () => { await one('select 1'); return { ok: true }; });

  // ---------- akun ----------
  const creds = (b) => {
    const email = String(b?.email || '').trim().toLowerCase(), password = String(b?.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) throw new Bad('Alamat email tidak valid.');
    if (password.length > 200) throw new Bad('Sandi terlalu panjang.');
    return { email, password };
  };
  app.get('/api/info', async () => ({ signup }));
  app.post('/api/daftar', async (req, rep) => {
    if (!signup) throw new Bad('Pendaftaran sedang ditutup.', 403);
    const { email, password } = creds(req.body);
    if (password.length < 10) throw new Bad('Sandi minimal 10 karakter.');
    if (!trySignup(req.ip)) throw new Bad('Terlalu banyak pendaftaran. Coba lagi nanti.', 429);
    const u = await one('insert into users (email, password_hash) values ($1, $2) on conflict (email) do nothing returning id', [email, await hashPassword(password)]);
    if (!u) throw new Bad('Email ini sudah terdaftar. Silakan masuk.', 409);
    await setLogin(rep, u.id); return { ok: true };
  });
  app.post('/api/masuk', async (req, rep) => {
    const { email, password } = creds(req.body);
    if (!tryLogin('ip' + req.ip) || !tryLogin('em' + email)) throw new Bad('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 429);
    const u = await login(email, password);
    if (!u) throw new Bad('Email atau sandi salah.', 401);
    await setLogin(rep, u.id); return { ok: true };
  });
  app.post('/api/keluar', async (req, rep) => { await closeLogin(req.cookies[NAME]); rep.clearCookie(NAME, { path: '/', secure }); return { ok: true }; });

  // ---------- riset ----------
  const plan = (u) => PLANS[u.plan] || PLANS.gratis;
  const usedToday = async (id, db = pool) => (await db.query(`select count(*)::int as n from research where user_id = $1 and source <> 'impor' and status not in ('diblokir','gagal') and not (status = 'dibatalkan' and started_at is null)
    and created_at >= date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta'`, [id])).rows[0].n;
  // Tiap iklan dari Apify berbayar, jadi seluruh server punya satu batas harian di atas kuota per pengguna.
  const adsToday = async (db) => (await db.query(`select coalesce(sum(case when status in ('antre','berjalan') then max_ads else found end), 0)::int as n from research where source = 'apify'
    and created_at >= date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta'`)).rows[0].n;
  const keywordOf = (b) => {
    const k = String(b?.keyword || '').replace(/\s+/g, ' ').trim();
    if (k.length < 2 || k.length > 80) throw new Bad('Kata kunci harus 2 sampai 80 karakter.');
    return k;
  };
  const mine = async (req) => {
    const r = UUID.test(req.params.id) && await one(`select ${COLS} from research where id = $1 and user_id = $2 and deleted_at is null`, [req.params.id, req.user.id]);
    if (!r) throw new Bad('Sesi riset tidak ditemukan.', 404);
    return r;
  };
  const adsOf = async (id) => (await q('select data, cover is not null as sampul from ads where research_id = $1', [id])).map((r) => ({ ...r.data, sampul: r.sampul }));

  app.get('/api/saya', async (req) => ({ email: req.user.email, paket: plan(req.user), terpakai: await usedToday(req.user.id), diblokirSampai: await blockedUntil() }));
  app.get('/api/riset', async (req) => q(`select ${COLS} from research where user_id = $1 and deleted_at is null order by created_at desc limit 50`, [req.user.id]));
  app.post('/api/riset', async (req) => {
    const keyword = keywordOf(req.body), scope = req.body.scope === 'shopee' ? 'shopee' : 'semua', p = plan(req.user);
    const max = Math.min(p.maxAds, Math.max(10, parseInt(req.body.maxAds, 10) || 60));
    const until = await blockedUntil();
    if (until) throw new Bad('Layanan data iklan sedang tidak tersedia. Riset baru bisa dimulai lagi pukul ' + until.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB. Sementara itu, pakai ekstensi lalu impor CSV-nya.', 503);
    const c = await pool.connect();
    try { // satu kunci untuk semua, supaya kuota dan batas harian tidak bisa ditembus dengan klik bersamaan
      await c.query('begin'); await c.query('select pg_advisory_xact_lock(7236002)');
      if (await usedToday(req.user.id, c) >= p.perHari) throw new Bad(`Kuota paket ${p.nama} habis: ${p.perHari} sesi per hari.`, 429);
      if (await adsToday(c) + max > adsPerDay) throw new Bad('Batas riset server untuk hari ini sudah tercapai. Coba jumlah iklan yang lebih kecil, tunggu pukul 00.00 WIB, atau pakai ekstensi lalu impor CSV-nya.', 503);
      const r = await c.query('insert into research (user_id, keyword, scope, max_ads) values ($1, $2, $3, $4) returning id', [req.user.id, keyword, scope, max]);
      await c.query('commit'); return r.rows[0];
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  });
  const tryImport = limiter(20, 60 * 60000);
  app.post('/api/riset/impor', async (req) => {
    const keyword = keywordOf(req.body);
    if (!tryImport(req.user.id)) throw new Bad('Terlalu banyak impor. Coba lagi sejam lagi.', 429);
    let ads; try { ads = adsFromCsv(String(req.body.csv || '')); } catch (e) { throw new Bad(e.message); }
    if (!ads.length) throw new Bad('Tidak ada baris iklan yang terbaca di CSV ini.');
    const r = await one(`insert into research (user_id, keyword, source, max_ads, status, found, summary, started_at, finished_at) values ($1, $2, 'impor', $3, 'selesai', $3, $4, now(), now()) returning id`, [req.user.id, keyword, ads.length, JSON.stringify(summarize(analyze(ads)))]);
    await saveAds(r.id, ads); return r;
  });
  app.get('/api/riset/:id', async (req) => {
    const r = await mine(req);
    if (r.status === 'antre') { // tunggu: worker berhenti mengambil antrean selama Apify menolak
      r.tunggu = await blockedUntil();
      r.posisi = (await one(`select count(*)::int as n from research where status = 'antre' and created_at < $1`, [r.created_at])).n + 1;
    }
    return { riset: r, hasil: r.status === 'selesai' ? analyze(await adsOf(r.id)) : null };
  });
  app.get('/api/riset/:id/sampul/:ad', async (req, rep) => {
    const { id, ad } = req.params;
    const r = UUID.test(id) && /^\d{12,20}$/.test(ad) && await one(`select a.cover from ads a join research r on r.id = a.research_id
      where r.id = $1 and r.user_id = $2 and r.deleted_at is null and a.ad_id = $3 and a.cover is not null`, [id, req.user.id, ad]);
    if (!r) throw new Bad('Sampul tidak ada.', 404);
    return rep.type('image/jpeg').header('cache-control', 'private, max-age=31536000, immutable').send(r.cover); // isinya tidak pernah berubah
  });
  app.get('/api/riset/:id/unduh.csv', async (req, rep) => {
    const r = await mine(req);
    return rep.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="riset-${r.id.slice(0, 8)}.csv"`).send(toCsv(analyze(await adsOf(r.id)).rows));
  });
  app.post('/api/riset/:id/batal', async (req) => {
    const r = await mine(req);
    await q(`update research set status = 'dibatalkan', finished_at = now() where id = $1 and status in ('antre','berjalan')`, [r.id]); return { ok: true };
  });
  app.delete('/api/riset/:id', async (req) => {
    const r = await mine(req);
    if (['antre', 'berjalan'].includes(r.status)) throw new Bad('Batalkan sesi ini dulu sebelum menghapus.', 409);
    // isinya dihapus; barisnya disimpan kosong supaya kuota harian tidak bisa diakali dengan menghapus
    await q('delete from ads where research_id = $1', [r.id]);
    await q(`update research set deleted_at = now(), keyword = '', note = '', summary = null where id = $1`, [r.id]); return { ok: true };
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await migrate();
  const app = await build();
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { await app.close(); await pool.end(); process.exit(0); });
  await app.listen({ host: '0.0.0.0', port: +(process.env.PORT || 3000) });
}
