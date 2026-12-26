// Pengelolaan lewat terminal: node src/admin.mjs <daftar|paket|sandi|tambah|apify|coba> [email atau kata kunci] [nilai]
import { randomBytes } from 'node:crypto';
import { migrate, pool, q } from './db.mjs';
import { hashPassword, PLANS } from './auth.mjs';
import { call, collect } from './apify.mjs';

const [cmd, mail, value] = process.argv.slice(2);
const email = String(mail || '').trim().toLowerCase();
await migrate();
const pw = randomBytes(9).toString('base64url');
if (cmd === 'daftar') console.table(await q(`select email, plan, created_at::date::text as daftar, (select count(*)::int from research r where r.user_id = u.id) as sesi from users u order by created_at desc`));
else if (cmd === 'paket' && PLANS[value]) console.log((await q('update users set plan = $2 where email = $1 returning email, plan', [email, value]))[0] || 'email tidak ditemukan');
else if (cmd === 'sandi' && email) {
  const [u] = await q('update users set password_hash = $2 where email = $1 returning id', [email, await hashPassword(pw)]);
  if (u) { await q('delete from logins where user_id = $1', [u.id]); console.log('Sandi baru:', pw); } else console.log('email tidak ditemukan');
} else if (cmd === 'tambah' && email.includes('@')) {
  await q('insert into users (email, password_hash, plan) values ($1, $2, $3)', [email, await hashPassword(pw), PLANS[value] ? value : 'gratis']);
  console.log('Akun dibuat. Sandi:', pw);
} else if (cmd === 'apify') { // cek token dan sisa pemakaian; tidak memakai saldo
  try {
    const { limits = {}, current = {} } = (await call('/v2/users/me/limits')).data;
    console.log(`Apify tersambung. Terpakai bulan ini US$${(+current.monthlyUsageUsd || 0).toFixed(2)} dari batas US$${limits.maxMonthlyUsageUsd ?? '?'}.`);
  } catch (e) { console.log('Apify belum tersambung:', e.message); process.exitCode = 1; }
} else if (cmd === 'coba' && mail) { // 10 iklan, paling mahal sekitar US$0,06
  try {
    const { ads, covers, found, note } = await collect({ keyword: mail, scope: value === 'shopee' ? 'shopee' : 'semua', max_ads: 10 });
    console.table(ads.map((a) => ({ jenis: a.label, fanpage: (a.caption || a.name).slice(0, 28), mulai: a.start && new Date(a.start).toISOString().slice(0, 10), variasi: a.variants, tipe: a.type, sampul: covers.has(a.id) ? 'ya' : 'tidak', link: a.target.slice(0, 40) })));
    console.log(`${found} iklan diterima, ${ads.length} setelah digabung. ${note}`);
  } catch (e) { console.log('Gagal:', e.message); process.exitCode = 1; }
} else console.log(`Pemakaian:\n  daftar\n  tambah EMAIL [${Object.keys(PLANS).join('|')}]\n  paket EMAIL ${Object.keys(PLANS).join('|')}\n  sandi EMAIL\n  apify                 cek token dan sisa pemakaian\n  coba "KATA" [shopee]   ambil 10 iklan sebagai percobaan`);
await pool.end();
