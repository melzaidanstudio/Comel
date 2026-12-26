import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { one, q } from './db.mjs';

const kdf = promisify(scrypt);
const OPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
export const PLANS = {
  gratis: { nama: 'Gratis', perHari: 3, maxAds: 60 },
  pro: { nama: 'Pro', perHari: 30, maxAds: 200 },
};
export const DAYS = 30;
const sha = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + (await kdf(pw, salt, 64, OPT)).toString('hex');
}
const DUMMY = await hashPassword(randomBytes(12).toString('hex'));
export async function login(email, pw) {
  const u = await one('select * from users where email = $1', [email]);
  // hash tetap dihitung untuk email yang tidak ada, supaya waktunya sama
  const [salt, want] = (u?.password_hash || DUMMY).split(':');
  const ok = timingSafeEqual(await kdf(pw, Buffer.from(salt, 'hex'), 64, OPT), Buffer.from(want, 'hex'));
  return u && ok ? u : null;
}
export async function openLogin(userId) {
  const token = randomBytes(32).toString('base64url');
  await q('delete from logins where expires_at < now()');
  await q('insert into logins values ($1, $2, now() + make_interval(days => $3))', [sha(token), userId, DAYS]);
  return token;
}
export const closeLogin = (token) => q('delete from logins where token_hash = $1', [sha(token || '')]);
export const userOf = (token) => (token ? one('select u.id, u.email, u.plan from logins l join users u on u.id = l.user_id where l.token_hash = $1 and l.expires_at > now()', [sha(token)]) : undefined);

/** Pembatas sederhana di memori: maksimal n percobaan per jendela waktu. */
export function limiter(n, ms) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.until < now) hits.delete(k); }, 60000).unref();
  return (key) => {
    const now = Date.now(); let h = hits.get(key);
    if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + ms }));
    return ++h.n <= n;
  };
}
