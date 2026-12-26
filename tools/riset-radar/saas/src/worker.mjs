import { pathToFileURL } from 'node:url';
import { blockedUntil, migrate, one, pool, q, saveAds } from './db.mjs';
import { Blocked, collect } from './collect.mjs';
import { analyze, summarize } from './analyze.mjs';

export const claim = () => one(`update research set status = 'berjalan', note = 'buka', started_at = now(), heartbeat_at = now()
  where id = (select id from research where status = 'antre' and source = 'browser' order by created_at for update skip locked limit 1) returning *`);

const finish = (id, status, note, summary = null) => q(`update research set status = $2, note = $3, summary = $4, finished_at = now() where id = $1 and status = 'berjalan'`, [id, status, String(note).slice(0, 500), summary && JSON.stringify(summary)]);

export async function run(job, opts = {}) {
  // selama berjalan, kolom note berisi langkah kerjanya: buka → baca → cocok
  const onProgress = async ({ found, screenshot, step }) => {
    const r = await one(`update research set found = $2, screenshot = coalesce($3, screenshot), note = coalesce($4, note), heartbeat_at = now() where id = $1 and status = 'berjalan' returning id`, [job.id, found, screenshot || null, step || null]);
    return !!r; // dibatalkan atau dihapus pengguna → berhenti
  };
  try {
    const { ads, covers, note, cancelled } = await collect(job, { ...opts, onProgress });
    if (cancelled) return;
    if (!ads.length) { // Facebook bisa membatasi dengan menjawab kosong: tiga kali berturut-turut dianggap dibatasi
      const last = await q(`select found from research where source = 'browser' and status = 'selesai' and id <> $1 and finished_at > now() - interval '1 hour' order by finished_at desc limit 2`, [job.id]);
      if (last.length === 2 && last.every((r) => r.found === 0)) throw new Blocked('Tiga sesi berturut-turut kosong. Facebook kemungkinan sedang membatasi server ini.');
    }
    await saveAds(job.id, ads, covers);
    await finish(job.id, 'selesai', note, summarize(analyze(ads.map((a) => ({ ...a, sampul: !!covers?.has(a.id) })))));
  } catch (e) {
    console.error(job.id, e);
    await finish(job.id, e instanceof Blocked ? 'diblokir' : 'gagal', e instanceof Blocked ? e.message : String(e.message || e).split('\n')[0].replace(/^page\.goto: (\S+) at .*/, 'Browser gagal membuka Ad Library ($1).'));
  }
}

async function main() {
  await migrate();
  let stop = false;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { stop = true; });
  console.log('worker siap');
  while (!stop) {
    try {
      // worker mati di tengah jalan: jangan biarkan sesi menggantung
      await q(`update research set status = 'gagal', note = 'Proses di server terhenti di tengah sesi.', finished_at = now() where status = 'berjalan' and heartbeat_at < now() - interval '4 minutes'`);
      const job = (await blockedUntil()) ? null : await claim();
      if (job) { await run(job); continue; }
    } catch (e) { console.error('worker', e); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  await pool.end();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
