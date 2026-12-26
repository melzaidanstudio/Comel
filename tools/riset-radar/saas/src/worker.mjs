import { pathToFileURL } from 'node:url';
import { blockedUntil, migrate, one, pool, q, saveAds } from './db.mjs';
import { collect, Paused } from './apify.mjs';
import { analyze, summarize } from './analyze.mjs';

export const claim = () => one(`update research set status = 'berjalan', note = 'buka', started_at = now(), heartbeat_at = now()
  where id = (select id from research where status = 'antre' order by created_at for update skip locked limit 1) returning *`);

const finish = (id, status, note, summary = null) => q(`update research set status = $2, note = $3, summary = $4, finished_at = now() where id = $1 and status = 'berjalan'`, [id, status, String(note).slice(0, 500), summary && JSON.stringify(summary)]);

export async function run(job, opts = {}) {
  // selama berjalan, note berisi langkah kerjanya (buka → baca → cocok) dan summary berisi iklan yang baru masuk
  const onProgress = async ({ found, step, latest }) => {
    const baru = latest && JSON.stringify({ baru: latest.map((a) => ({ id: a.id, label: a.label, nama: a.caption || a.name || a.slug, teks: a.text })) }).replaceAll('\\u0000', '');
    const r = await one(`update research set found = $2, summary = coalesce($3, summary), note = coalesce($4, note), heartbeat_at = now() where id = $1 and status = 'berjalan' returning id`, [job.id, found, baru || null, step || null]);
    return !!r; // dibatalkan atau dihapus pengguna → berhenti
  };
  try {
    const { ads, covers, found, note, cancelled } = await collect(job, { ...opts, onProgress });
    if (cancelled) return;
    await onProgress({ found }); // jumlah akhir, dasar hitungan batas harian
    await saveAds(job.id, ads, covers);
    await finish(job.id, 'selesai', note, summarize(analyze(ads.map((a) => ({ ...a, sampul: !!covers?.has(a.id) })))));
  } catch (e) {
    console.error(job.id, e);
    await finish(job.id, e instanceof Paused ? 'diblokir' : 'gagal', String(e.message || e).split('\n')[0]);
  }
}

const SLOTS = 3; // riset yang berjalan bersamaan
async function main() {
  await migrate();
  let stop = false;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { stop = true; });
  console.log('worker siap');
  const slot = async () => { while (!stop) {
    try {
      // worker mati di tengah jalan: jangan biarkan sesi menggantung
      await q(`update research set status = 'gagal', note = 'Proses di server terhenti di tengah sesi.', finished_at = now() where status = 'berjalan' and heartbeat_at < now() - interval '4 minutes'`);
      const job = (await blockedUntil()) ? null : await claim();
      if (job) { await run(job); continue; }
    } catch (e) { console.error('worker', e); }
    await new Promise((r) => setTimeout(r, 2000));
  } };
  await Promise.all(Array.from({ length: SLOTS }, slot));
  await pool.end();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
