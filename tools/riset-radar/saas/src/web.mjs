import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { blockedUntil, migrate, one, pool, q, saveAds } from './db.mjs';
import { closeLogin, DAYS, hashPassword, limiter, login, openLogin, PLANS, userOf } from './auth.mjs';
import { analyze } from './analyze.mjs';
import { adsFromCsv, toCsv } from './csv.mjs';

const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const COLS = 'id, keyword, scope, source, max_ads, status, found, note, created_at, started_at, finished_at, screenshot is not null as has_shot';

class Bad extends Error { constructor(msg, statusCode = 400) { super(msg); this.statusCode = statusCode; } }

export async function build({ publicUrl = process.env.PUBLIC_URL || 'http://localhost:3000', signup = process.env.ALLOW_SIGNUP !== 'false', loginLimit = 10, signupLimit = 5 } = {}) {
  const origin = new URL(publicUrl).origin, secure = origin.startsWith('https:');
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', trustProxy: 1, bodyLimit: 3 * 1024 * 1024 });
  await app.register(cookie);
  const tryLogin = limiter(loginLimit, 15 * 60000), trySignup = limiter(signupLimit, 60 * 60000);
  const NAME = secure ? '__Host-radar' : 'radar';
  // tanpa nilai balik: reply Fastify bersifat thenable, meng-await-nya membuat permintaan menggantung
  const setLogin = async (rep, id) => { rep.setCookie(NAME, await openLogin(id), { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: DAYS * 86400 }); };

  app.addHook('onRequest', async (req, rep) => {
    rep.headers({
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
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

  const html = file('index.html'), css = file('app.css'), js = file('app.js'), icon = file('icon.svg');
  for (const r of ['/', '/riset/:id']) app.get(r, (_, rep) => rep.type('text/html; charset=utf-8').send(html));
  app.get('/app.css', (_, rep) => rep.type('text/css; charset=utf-8').send(css));
  app.get('/app.js', (_, rep) => rep.type('text/javascript; charset=utf-8').send(js));
  app.get('/icon.svg', (_, rep) => rep.type('image/svg+xml').send(icon));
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
  const usedToday = async (id, db = pool) => (await db.query(`select count(*)::int as n from research where user_id = $1 and source = 'browser' and status not in ('diblokir','gagal') and not (status = 'dibatalkan' and started_at is null)
    and created_at >= date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta'`, [id])).rows[0].n;
  const keywordOf = (b) => {
    const k = String(b?.keyword || '').replace(/\s+/g, ' ').trim();
    if (k.length < 2 || k.length > 80) throw new Bad('Kata kunci harus 2 sampai 80 karakter.');
    return k;
  };
  const mine = async (req, cols = COLS) => {
    const r = UUID.test(req.params.id) && await one(`select ${cols} from research where id = $1 and user_id = $2 and deleted_at is null`, [req.params.id, req.user.id]);
    if (!r) throw new Bad('Sesi riset tidak ditemukan.', 404);
    return r;
  };
  const adsOf = async (id) => (await q('select data from ads where research_id = $1', [id])).map((r) => r.data);

  app.get('/api/saya', async (req) => ({ email: req.user.email, paket: plan(req.user), terpakai: await usedToday(req.user.id), diblokirSampai: await blockedUntil() }));
  app.get('/api/riset', async (req) => q(`select ${COLS} from research where user_id = $1 and deleted_at is null order by created_at desc limit 50`, [req.user.id]));
  app.post('/api/riset', async (req) => {
    const keyword = keywordOf(req.body), scope = req.body.scope === 'shopee' ? 'shopee' : 'semua', p = plan(req.user);
    const max = Math.min(p.maxAds, Math.max(10, parseInt(req.body.maxAds, 10) || 60));
    const until = await blockedUntil();
    if (until) throw new Bad('Facebook sedang menolak browser server. Sesi baru dibuka lagi pukul ' + until.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB. Sementara itu, pakai ekstensi lalu impor CSV.', 503);
    const c = await pool.connect();
    try { // kunci per pengguna supaya kuota tidak bisa ditembus dengan klik bersamaan
      await c.query('begin'); await c.query('select 1 from users where id = $1 for update', [req.user.id]);
      if (await usedToday(req.user.id, c) >= p.perHari) throw new Bad(`Kuota paket ${p.nama} habis: ${p.perHari} sesi per hari.`, 429);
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
    const r = await one(`insert into research (user_id, keyword, source, max_ads, status, found, started_at, finished_at) values ($1, $2, 'impor', $3, 'selesai', $3, now(), now()) returning id`, [req.user.id, keyword, ads.length]);
    await saveAds(r.id, ads); return r;
  });
  app.get('/api/riset/:id', async (req) => {
    const r = await mine(req);
    if (r.status === 'antre') r.posisi = (await one(`select count(*)::int as n from research where status in ('antre','berjalan') and source = 'browser' and created_at < $1`, [r.created_at])).n + 1;
    return { riset: r, hasil: r.status === 'selesai' ? analyze(await adsOf(r.id)) : null };
  });
  app.get('/api/riset/:id/layar.jpg', async (req, rep) => {
    const r = await mine(req, 'screenshot');
    if (!r.screenshot) throw new Bad('Belum ada tangkapan layar.', 404);
    return rep.type('image/jpeg').send(r.screenshot);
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
    await q(`update research set deleted_at = now(), keyword = '', note = '', screenshot = null where id = $1`, [r.id]); return { ok: true };
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await migrate();
  const app = await build();
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { await app.close(); await pool.end(); process.exit(0); });
  await app.listen({ host: '0.0.0.0', port: +(process.env.PORT || 3000) });
}
