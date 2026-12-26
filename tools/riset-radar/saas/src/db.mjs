import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://radar:radar@localhost:5432/radar', max: 10 });
export const q = async (sql, args = []) => (await pool.query(sql, args)).rows;
export const one = async (sql, args = []) => (await q(sql, args))[0];

const SCHEMA = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  password_hash text not null,
  plan text not null default 'gratis',
  created_at timestamptz not null default now()
);
create table if not exists logins (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create table if not exists research (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  keyword text not null,
  scope text not null default 'semua' check (scope in ('semua','shopee')),
  source text not null default 'apify',
  max_ads int not null,
  status text not null default 'antre' check (status in ('antre','berjalan','selesai','diblokir','gagal','dibatalkan')),
  found int not null default 0,
  note text not null default '',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  heartbeat_at timestamptz,
  finished_at timestamptz,
  deleted_at timestamptz
);
create index if not exists research_user on research (user_id, created_at desc);
create index if not exists research_queue on research (created_at) where status = 'antre';
create table if not exists ads (
  research_id uuid not null references research on delete cascade,
  ad_id text not null,
  data jsonb not null,
  primary key (research_id, ad_id)
);
-- tambahan untuk database yang sudah berjalan
alter table ads add column if not exists cover bytea;
alter table research add column if not exists summary jsonb;
-- 'browser' = riset lama dari masa server masih membuka Ad Library sendiri
alter table research drop constraint if exists research_source_check;
alter table research add constraint research_source_check check (source in ('apify','browser','impor'));
alter table research alter column source set default 'apify';
alter table research drop column if exists screenshot;`;

export async function migrate() {
  const c = await pool.connect();
  try { // kunci: web dan worker bisa start bersamaan
    await c.query('begin'); await c.query('select pg_advisory_xact_lock(7236001)');
    await c.query(SCHEMA); await c.query('commit');
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}

/** covers: Map id iklan → JPEG kecil untuk ditampilkan di hasil. */
export async function saveAds(researchId, ads, covers = new Map()) {
  if (!ads.length) return;
  await pool.query(
    `insert into ads (research_id, ad_id, data, cover)
     select $1, x->>'id', x, c.jpg from jsonb_array_elements($2::jsonb) x
     left join unnest($3::text[], $4::bytea[]) as c(id, jpg) on c.id = x->>'id'
     on conflict (research_id, ad_id) do update set data = excluded.data, cover = excluded.cover`,
    [researchId, JSON.stringify(ads).replaceAll('\\u0000', ''), [...covers.keys()], [...covers.values()]]);
}

export const COOLDOWN_MIN = 10;
/** Setelah Apify menolak akun ini, antrean berhenti selama COOLDOWN_MIN. */
export async function blockedUntil() {
  const r = await one(`select max(finished_at) + make_interval(mins => $1) as t from research where status = 'diblokir' and source = 'apify'`, [COOLDOWN_MIN]);
  return r.t && r.t > new Date() ? r.t : null;
}
