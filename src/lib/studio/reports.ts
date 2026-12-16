/**
 * Laporan berkala studio postingan, mengikuti skill threads-skill (MIT):
 * - threads-audit: bedah postingan sendiri (kelipatan median, sebaran, balasan) → STOP / PERBANYAK
 * - threads-viral: postingan yang sedang jalan di niche → rumus hook dominan & pola struktur
 * - threads-plan: rencana minggu ini (tipe, format, jam, rumus, sudut) → draf AI (opsional)
 */
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db';
import { insights, posts, type ThreadsAccount } from '../db/schema';
import { resolveProvider } from '../llm';
import { log } from '../logger';
import { effectivePersona } from '../persona';
import { contentStatistic, contentToPost, listOwnContent, searchThreads } from '../repliz';
import { fetchPostPage } from '../scraper';
import { getSettings } from '../settings';
import { bersihkan } from '../threads-skill/humanize';
import { askJson } from './ai';
import { RUMUS_TEXT } from './hooks';
import { zonedDate, zonedToUtc } from './time';

export type InsightKind = 'audit' | 'viral' | 'plan';

export async function latestInsight(accountId: number, kind: InsightKind) {
  const [row] = await db.select().from(insights)
    .where(and(eq(insights.accountId, accountId), eq(insights.kind, kind))).orderBy(desc(insights.createdAt)).limit(1);
  return row || null;
}

async function saveInsight(accountId: number, kind: InsightKind, data: Record<string, unknown>) {
  const [row] = await db.insert(insights).values({ accountId, kind, data }).returning();
  // simpan 10 laporan terakhir per jenis
  const old = await db.select({ id: insights.id }).from(insights)
    .where(and(eq(insights.accountId, accountId), eq(insights.kind, kind))).orderBy(desc(insights.createdAt)).offset(10);
  if (old.length) await db.delete(insights).where(inArray(insights.id, old.map((o) => o.id)));
  return row;
}

const median = (xs: number[]) => {
  const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return 0;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
const firstLine = (t: string) => (t.split(/\r?\n/).find((l) => l.trim()) || '').slice(0, 140);

async function personaText(a: ThreadsAccount) {
  const p = await effectivePersona(a.id);
  return [p.soul.trim().slice(0, 2000), p.memory.trim().slice(0, 1000)].filter(Boolean).join('\n\n') || '(persona kosong)';
}

// ---------- threads-audit ----------
export async function runAudit(a: ThreadsAccount) {
  if (!a.replizAccountId) throw new Error('Akun belum terhubung ke Repliz');
  const rows: Array<{ id: string; url: string; hook: string; text: string; views: number; likes: number; replies: number; shares: number; createdAt: string }> = [];
  let token: string | undefined;
  for (let page = 0; page < 3 && rows.length < 30; page++) {
    const r = await listOwnContent(a.replizAccountId, token);
    for (const c of r.docs || []) {
      if (rows.length >= 30) break;
      if ((c as { additionalInfo?: { isReply?: boolean } }).additionalInfo?.isReply) continue;
      const text = [c.description, c.textAttachment?.text].filter(Boolean).join('\n');
      let st: Awaited<ReturnType<typeof contentStatistic>> = {};
      try { st = await contentStatistic(c.id, a.replizAccountId); } catch { /* statistik opsional */ }
      const ins = (st.insight || {}) as Record<string, unknown>;
      rows.push({
        id: c.id, url: c.url || '', hook: firstLine(text), text: text.slice(0, 500),
        views: num(ins.views ?? ins.view ?? ins.impressions), likes: num(st.like ?? ins.likes),
        replies: num(st.comment ?? ins.replies), shares: num(st.share) + num(ins.reposts) + num(ins.quotes) + num(ins.shares),
        createdAt: c.createdAt || '',
      });
    }
    token = r.nextToken;
    if (!token) break;
  }
  if (!rows.length) {
    return saveInsight(a.id, 'audit', { n: 0, ringkasan: 'Belum ada postingan di akun ini untuk diaudit.', stop: '', perbanyak: '', temuan: [], rows: [] });
  }
  const useViews = rows.some((r) => r.views > 0);
  const base = (r: typeof rows[number]) => (useViews ? r.views : r.likes + r.replies * 2 + r.shares * 3);
  const med = median(rows.map(base)) || 1;
  const scored = rows.map((r) => {
    const v = r.views || 0;
    return {
      ...r,
      kelipatan: Math.round((base(r) / med) * 10) / 10,
      sebaran: v ? Math.round(((r.shares) / v) * 10000) / 10 : null,
      balasanPer1k: v ? Math.round((r.replies / v) * 10000) / 10 : null,
    };
  }).sort((x, y) => y.kelipatan - x.kelipatan);

  const provider = await resolveProvider(a.providerId);
  const table = scored.map((r) => `${r.kelipatan}x | view ${r.views} | suka ${r.likes} | balasan ${r.replies} | sebaran ${r.shares} | ${r.hook}`).join('\n');
  const ai = await askJson<{ ringkasan?: string; temuan?: string[]; stop?: string; perbanyak?: string }>(provider,
    'Kamu menjalankan skill threads-audit: bedah postingan Threads milik akun sendiri. Urutkan dengan kelipatan dan sebaran, bukan view mentah. Bedakan ramai (banyak balasan) dan menyebar (repost/quote/share). Bandingkan 5 teratas dan 5 terbawah: rumus baris pertama, format, ada bukti/angka, tema di dalam/luar niche, panjang. Sebut tingkat keyakinan; dengan sedikit postingan katakan polanya belum terlihat, jangan mengarang.',
    `Persona akun:\n${await personaText(a)}\n\n${rows.length} postingan, median ${useViews ? 'view' : 'skor interaksi'} ${med}.\nkelipatan | view | suka | balasan | sebaran | baris pertama\n${table}\n\nRumus hook (threads-hook):\n${RUMUS_TEXT}\n\nJSON: {"ringkasan":"2 kalimat","temuan":["klaim + bukti + keyakinan", "..."],"stop":"yang harus dihentikan","perbanyak":"yang harus diperbanyak"}`);
  const data = { n: rows.length, median: med, basis: useViews ? 'view' : 'interaksi', ...ai, top: scored.slice(0, 5), bottom: scored.slice(-5) };
  await log('info', `studio:${a.name}`, `Audit: ${rows.length} postingan. STOP: ${ai.stop || '-'} · PERBANYAK: ${ai.perbanyak || '-'}`);
  return saveInsight(a.id, 'audit', data);
}

// ---------- threads-viral ----------
export async function runViral(a: ThreadsAccount) {
  if (!a.replizAccountId) throw new Error('Akun belum terhubung ke Repliz');
  const provider = await resolveProvider(a.providerId);
  const persona = await personaText(a);
  const q = await askJson<{ kata?: string[] }>(provider,
    'Kamu memilih kata pencarian Threads untuk riset niche (skill threads-viral).',
    `Persona akun:\n${persona}\n\nBuat 3 kata pencarian pendek (1-3 kata, bahasa Indonesia) untuk menemukan postingan yang sedang ramai di niche akun ini. JSON: {"kata":["...","...","..."]}`, 400);
  const queries = (q.kata || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 3);
  if (!queries.length) throw new Error('AI tidak memberi kata pencarian niche');

  const seen = new Map<string, ReturnType<typeof contentToPost>>();
  for (const search of queries) {
    try {
      const r = await searchThreads({ accountId: a.replizAccountId, search, sort: 'TOP', mode: 'KEYWORD' });
      for (const c of r.docs || []) { const p = contentToPost(c); if (p.username && p.username !== a.username && !seen.has(p.code)) seen.set(p.code, p); }
    } catch (e) { await log('warn', `studio:${a.name}`, `Riset viral: pencarian "${search}" gagal: ${(e as Error).message}`); }
  }
  // metrik nyata lewat Lightpanda untuk sampel (Repliz tidak memberi angka)
  const sample = [...seen.values()].slice(0, 15);
  if (!sample.length) {
    return saveInsight(a.id, 'viral', { kata: queries, n: 0, ringkasan: 'Pencarian niche tidak menemukan postingan saat ini.', rumus: [], pola: [], hookUntukmu: [], sampel: [] });
  }
  const withMetrics: Array<{ akun: string; hook: string; suka: number; balasan: number; repost: number; url: string }> = [];
  for (const p of sample) {
    try {
      const { root } = await fetchPostPage(p.username, p.code);
      if (root) withMetrics.push({ akun: `@${p.username}`, hook: firstLine(p.text), suka: root.likes, balasan: root.replies, repost: root.reposts + root.quotes, url: p.url });
    } catch (e) {
      if ((e as { code?: string }).code === 'LIGHTPANDA_MISSING') break; // tanpa metrik: pakai urutan TOP dari Repliz
    }
  }
  withMetrics.sort((x, y) => (y.suka + y.balasan * 2 + y.repost * 3) - (x.suka + x.balasan * 2 + x.repost * 3));
  const adaMetrik = withMetrics.length > 0;
  const table = adaMetrik
    ? `akun | suka | balasan | repost | baris pertama\n${withMetrics.map((r) => `${r.akun} | suka ${r.suka} | balasan ${r.balasan} | repost ${r.repost} | ${r.hook}`).join('\n')}`
    : `Metrik tidak terbaca; urutan dari pencarian TOP Repliz (perkiraan kasar).\nakun | baris pertama\n${sample.map((p) => `@${p.username} | ${firstLine(p.text)}`).join('\n')}`;
  const ai = await askJson<{ ringkasan?: string; rumus?: string[]; pola?: string[]; hookUntukmu?: string[] }>(provider,
    'Kamu menjalankan skill threads-viral: baca postingan niche yang sedang jalan, beri nama rumus hook-nya dari 26 rumus threads-hook, bandingkan sepertiga atas dengan bawah, lalu tulis baris pertama versi akun ini. Tiru rumusnya, bukan kalimatnya. Catatan: data ini tanpa median per akun, jadi sebut keyakinan dengan jujur.',
    `Persona akun:\n${persona}\n\nPostingan niche (urut dari paling ramai):\n${table}\n\nRumus hook:\n${RUMUS_TEXT}\n\nJSON: {"ringkasan":"2 kalimat","rumus":["#n Nama: berapa kali di sepertiga atas"],"pola":["kesamaan struktur di atas yang tidak ada di bawah"],"hookUntukmu":["3 baris pertama siap pakai untuk akun ini"]}`);
  const hooks = (ai.hookUntukmu || []).map((h) => bersihkan(String(h)).text).slice(0, 3);
  const n = adaMetrik ? withMetrics.length : sample.length;
  await log('info', `studio:${a.name}`, `Riset viral: ${n} postingan niche${adaMetrik ? '' : ' (tanpa metrik)'} (${queries.join(' · ')}).`);
  return saveInsight(a.id, 'viral', { kata: queries, n, metrik: adaMetrik, ...ai, hookUntukmu: hooks, sampel: withMetrics.slice(0, 10) });
}

// ---------- threads-plan ----------
export type PlanSlot = { tanggal: string; hari: string; jam: string; tipe: string; format: string; rumus: string; sudut: string };

const POST_RULES = `Aturan postingan Threads (threads-post + threads-human):
- Maksimal 500 karakter. Baris pertama memakai rumus hook yang diminta, di bawah 120 karakter, tanpa sapaan.
- Satu gagasan, satu ajakan saja (boleh tanpa ajakan untuk opini).
- Tanpa em dash atau en dash, tanpa kata klise AI, tanpa hashtag di teks (topic tag diisi terpisah).
- Pakai cerita, angka, atau kejadian dari persona/memori; jangan mengarang angka yang tidak ada.`;

export async function runPlan(a: ThreadsAccount, opts: { writeDrafts?: boolean } = {}) {
  const settings = await getSettings();
  const tz = settings.timezone || 'Asia/Jakarta';
  const provider = await resolveProvider(a.providerId);
  const persona = await personaText(a);
  const audit = await latestInsight(a.id, 'audit');
  const viral = await latestInsight(a.id, 'viral');
  const recent = await db.select({ text: posts.text }).from(posts).where(eq(posts.accountId, a.id)).orderBy(desc(posts.createdAt)).limit(10);
  const days = Array.from({ length: 7 }, (_, i) => zonedDate(i + 1, tz));
  const n = Math.max(1, Math.min(7, a.postsPerWeek || 5));

  const ai = await askJson<{ ringkasan?: string; slot?: PlanSlot[] }>(provider,
    `Kamu menjalankan skill threads-plan: susun minggu Threads. Campur tipe (Bukti, Ajar, Opini, Cerita, Tawaran, Percakapan), jangan dua tipe sama berturut-turut. Tiap slot: sudut spesifik, bukan topik umum. Jam untuk audiens Indonesia biasanya 19:00-21:00. Format HANYA "teks" (Comel baru bisa menjadwalkan teks). Kalau ada hasil audit, itu dasar paling kuat.`,
    `Persona akun:\n${persona}\n\nAudit terakhir: ${audit ? JSON.stringify({ stop: audit.data.stop, perbanyak: audit.data.perbanyak, temuan: audit.data.temuan }) : '(belum ada)'}\nRiset viral terakhir: ${viral ? JSON.stringify({ rumus: viral.data.rumus, pola: viral.data.pola }) : '(belum ada)'}\nPostingan terakhir (jangan ulangi temanya):\n${recent.map((r) => `- ${r.text.slice(0, 100)}`).join('\n') || '(belum ada)'}\n\nRumus hook:\n${RUMUS_TEXT}\n\nSusun ${n} slot untuk tanggal-tanggal ini (pilih ${n}): ${days.join(', ')}.\nJSON: {"ringkasan":"1 kalimat alasan susunan minggu ini","slot":[{"tanggal":"YYYY-MM-DD","hari":"Senin","jam":"19:00","tipe":"Bukti","format":"teks","rumus":"#6 Bukti Angka","sudut":"sudut spesifik"}]}`, 2200);
  const slots = (ai.slot || []).filter((s) => days.includes(s.tanggal) && /^\d{1,2}:\d{2}$/.test(s.jam)).slice(0, n);
  const row = await saveInsight(a.id, 'plan', { ringkasan: ai.ringkasan || '', slot: slots, dibuat: new Date().toISOString() });
  await log('info', `studio:${a.name}`, `Rencana minggu ini: ${slots.length} slot.`);

  let drafts = 0;
  if (opts.writeDrafts ?? a.postAutoPlan) {
    for (const s of slots) {
      try {
        const d = await askJson<{ teks?: string; topik?: string }>(provider,
          `Kamu menulis satu postingan Threads untuk akun ini.\n${POST_RULES}`,
          `Persona akun:\n${persona}\n\nSlot: ${s.hari} ${s.tanggal} ${s.jam} · tipe ${s.tipe} · rumus ${s.rumus} · sudut: ${s.sudut}\n${viral?.data.hookUntukmu ? `Contoh baris pertama yang jalan di niche: ${JSON.stringify(viral.data.hookUntukmu)}` : ''}\n\nJSON: {"teks":"isi postingan (maks 500 karakter)","topik":"satu topic tag tanpa #, boleh kosong"}`, 1200);
        const text = bersihkan(String(d.teks || '')).text.slice(0, 500);
        if (!text) continue;
        await db.insert(posts).values({
          accountId: a.id, text, topic: String(d.topik || '').replace(/^#/, '').trim().slice(0, 50),
          scheduleAt: zonedToUtc(s.tanggal, s.jam, tz), status: 'draft', source: 'plan', slot: { ...s },
        });
        drafts++;
      } catch (e) {
        await log('warn', `studio:${a.name}`, `Draf untuk slot ${s.tanggal} ${s.jam} gagal: ${(e as Error).message}`);
      }
    }
    if (drafts) await log('info', `studio:${a.name}`, `${drafts} draf dibuat dari rencana, menunggu pemeriksaan.`);
  }
  return { insight: row, drafts };
}
