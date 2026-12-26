// Pengelolaan lewat terminal: node src/admin.mjs <daftar|paket|sandi|tambah> [email] [nilai]
import { randomBytes } from 'node:crypto';
import { migrate, pool, q } from './db.mjs';
import { hashPassword, PLANS } from './auth.mjs';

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
} else console.log(`Pemakaian:\n  daftar\n  tambah EMAIL [${Object.keys(PLANS).join('|')}]\n  paket EMAIL ${Object.keys(PLANS).join('|')}\n  sandi EMAIL`);
await pool.end();
