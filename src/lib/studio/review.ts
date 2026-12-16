/**
 * Gerbang pemeriksaan draf: lint pasti (threads-post) + penilaian AI berdasarkan laporan
 * threads-plan, threads-viral, threads-audit terbaru. Lolos → siap (dry-run) atau langsung
 * dijadwalkan ke Repliz. Tidak lolos → AI menulis ulang dan menunggu persetujuan.
 */
import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { db } from '../db';
import { posts, threadsAccounts, type PostRow, type ThreadsAccount } from '../db/schema';
import { resolveProvider } from '../llm';
import { log } from '../logger';
import { effectivePersona } from '../persona';
import { createSchedule, deleteSchedule, getSchedule, ReplizError, scheduleIdOf } from '../repliz';
import { tandaiStruktur } from '../threads-skill/humanize';
import { askJson } from './ai';
import { RUMUS_TEXT } from './hooks';
import { lintPost } from './lint';
import { fullText, lintUtas, rapikanUtas, STORY_RULES, writeStory } from './story';
import { latestInsight, runAudit, runPlan, runViral } from './reports';

export const PASS_MIN = 60; // tiap pemeriksaan
export const PASS_AVG = 70; // rata-rata
export const RECHECK_HOURS = 6;

type Score = { skor: number; catatan: string };
export type Review = {
  lolos: boolean; plan: Score; viral: Score; audit: Score; cerita: Score; rata: number;
  lint: ReturnType<typeof lintPost>; pola: string[]; rumus?: string; checkedAt: string;
};
export type Scores = { plan: number; viral: number; audit: number; cerita: number };

const clampScore = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

/** Putusan dari skor + lint (murni, bisa dites). */
export function verdict(s: Scores, lintGagal: number) {
  const xs = [s.plan, s.viral, s.audit, s.cerita];
  const rata = Math.round(xs.reduce((x, y) => x + y, 0) / xs.length);
  return { rata, lolos: !lintGagal && rata >= PASS_AVG && Math.min(...xs) >= PASS_MIN };
}

async function update(id: number, patch: Partial<typeof posts.$inferInsert>) {
  await db.update(posts).set({ ...patch, updatedAt: new Date() }).where(eq(posts.id, id));
}

const numbered = (parts: string[]) => parts.map((t, i) => `[Bagian ${i + 1}/${parts.length}]\n${t}`).join('\n\n');

async function personaFor(a: ThreadsAccount) {
  const p = await effectivePersona(a.id);
  return [p.soul.trim().slice(0, 2000), p.memory.trim().slice(0, 1000)].filter(Boolean).join('\n\n') || '(persona kosong)';
}

/** Periksa satu draf (utas). Return status baru. */
export async function reviewPost(p: PostRow, a: ThreadsAccount): Promise<string> {
  const parts = fullText(p);
  const lint = lintUtas(parts, p.topic);
  const pola = [...new Set(parts.flatMap((t) => tandaiStruktur(t).map((x) => x.nama)))];
  const [plan, viral, audit] = await Promise.all([latestInsight(a.id, 'plan'), latestInsight(a.id, 'viral'), latestInsight(a.id, 'audit')]);
  const persona = await personaFor(a);
  const provider = await resolveProvider(a.providerId);
  const ai = await askJson<{ plan?: Score; viral?: Score & { rumus?: string }; audit?: Score; cerita?: Score; perbaikan?: unknown; topik?: string }>(provider,
    `Kamu editor utas Threads yang memeriksa draf sebelum dijadwalkan. Nilai 0-100 dengan jujur dan pelit (70 = layak terbit, 85+ = jarang):
- plan (threads-plan): cocok dengan slot dan rencana minggu ini, sudut spesifik (bukan topik umum), tidak mengulang tema.
- viral (threads-viral + threads-hook): kalimat pertama memakai rumus hook yang jelas, membuka loop, kuat dibaca sekali lirik.
- audit (threads-audit): sejalan dengan PERBANYAK, menghindari STOP, dan JUJUR: angka, hasil, testimoni, atau pengalaman pribadi yang tidak ada di persona/memori/data audit dianggap karangan, skor audit maksimal 40.
- cerita (kerangka HEIA + storytelling): bagian 1 hook + empati, ada isi yang mengedukasi dengan tokoh/konflik dan detail spesifik (show don't tell), ada aksi praktis, ditutup CTA komentar call to value (GAIN/PAIN). Draf satu postingan pendek tanpa alur, ajakan ke bio di tengah cerita, atau CTA pasif: skor cerita maksimal 50.
Beri catatan singkat yang bisa ditindaklanjuti per skor.
Kalau ada skor di bawah ${PASS_MIN} atau rata-rata di bawah ${PASS_AVG}, isi "perbaikan" dengan utas baru (array 3-5 bagian) yang memperbaiki semua catatan, tetap dalam suara akun, mempertahankan gagasan dan fakta asli draf. Kalau sudah bagus, "perbaikan" array kosong.

Aturan utas untuk perbaikan:
${STORY_RULES}`,
    `Persona & memori akun:\n${persona}\n\nRencana minggu ini: ${plan ? JSON.stringify(plan.data.slot) : '(belum ada)'}\nSlot draf ini: ${p.slot ? JSON.stringify(p.slot) : '(ditulis manual)'}\nRiset viral: ${viral ? JSON.stringify({ rumus: viral.data.rumus, pola: viral.data.pola, hookUntukmu: viral.data.hookUntukmu }) : '(belum ada)'}\nAudit akun: ${audit ? JSON.stringify({ stop: audit.data.stop, perbanyak: audit.data.perbanyak, temuan: audit.data.temuan }) : '(belum ada)'}\n\nRumus hook:\n${RUMUS_TEXT}\n\nHasil lint: GAGAL ${JSON.stringify(lint.gagal)} · AWAS ${JSON.stringify(lint.awas)} · pola AI ${JSON.stringify(pola)}\n\nDraf (topic tag: ${p.topic || '-'}), ${parts.length} bagian:\n"""\n${numbered(parts)}\n"""\n\nJSON: {"plan":{"skor":0,"catatan":""},"viral":{"skor":0,"catatan":"","rumus":"#n Nama"},"audit":{"skor":0,"catatan":""},"cerita":{"skor":0,"catatan":""},"perbaikan":["bagian 1","bagian 2","..."],"topik":""}`, 3200);

  const scores = { plan: clampScore(ai.plan?.skor), viral: clampScore(ai.viral?.skor), audit: clampScore(ai.audit?.skor), cerita: clampScore(ai.cerita?.skor) };
  const v = verdict(scores, lint.gagal.length);
  const review: Review = {
    lolos: v.lolos, rata: v.rata, lint, pola, rumus: ai.viral?.rumus, checkedAt: new Date().toISOString(),
    plan: { skor: scores.plan, catatan: String(ai.plan?.catatan || '') },
    viral: { skor: scores.viral, catatan: String(ai.viral?.catatan || '') },
    audit: { skor: scores.audit, catatan: String(ai.audit?.catatan || '') },
    cerita: { skor: scores.cerita, catatan: String(ai.cerita?.catatan || '') },
  };

  if (v.lolos) {
    await update(p.id, { review, checkedAt: new Date(), status: 'ready', revision: '', revisionReplies: [], error: '' });
    if (!a.postDryRun) return publishPost({ ...p, status: 'ready' }, a);
    return 'ready';
  }
  const fix = rapikanUtas(Array.isArray(ai.perbaikan) ? ai.perbaikan : ai.perbaikan ? [ai.perbaikan] : []);
  const changed = fix.length > 0 && fix.join('\n') !== parts.join('\n');
  await update(p.id, {
    review, checkedAt: new Date(), status: changed ? 'revision' : 'needs_edit',
    revision: changed ? fix[0] : '', revisionReplies: changed ? fix.slice(1) : [],
  });
  return changed ? 'revision' : 'needs_edit';
}

/** Tulis ulang draf dengan kerangka HEIA → menjadi revisi yang menunggu persetujuan. */
export async function rewritePost(p: PostRow, a: ThreadsAccount): Promise<string> {
  const [viral, audit] = await Promise.all([latestInsight(a.id, 'viral'), latestInsight(a.id, 'audit')]);
  const provider = await resolveProvider(a.providerId);
  const brief = [
    p.slot ? `Slot rencana: ${p.slot.hari || ''} ${p.slot.tanggal || ''} ${p.slot.jam || ''} · tipe ${p.slot.tipe || '-'} · rumus hook ${p.slot.rumus || '-'} · sudut: ${p.slot.sudut || '-'}` : '',
    `Draf lama (pertahankan gagasan dan fakta aslinya, buang angka/pengalaman yang tidak ada di persona, tulis ulang jadi utas HEIA yang bercerita dan mengedukasi):\n"""\n${numbered(fullText(p))}\n"""`,
  ].filter(Boolean).join('\n\n');
  const d = await writeStory(provider, {
    persona: await personaFor(a), brief, hooks: viral?.data.hookUntukmu,
    audit: audit ? { stop: audit.data.stop, perbanyak: audit.data.perbanyak } : undefined,
  });
  if (!d.utas.length) throw new Error('AI tidak menghasilkan utas');
  await update(p.id, { status: 'revision', revision: d.utas[0], revisionReplies: d.utas.slice(1), ...(d.topik && !p.topic ? { topic: d.topik } : {}) });
  return 'revision';
}

/** Kirim draf yang lolos ke jadwal Repliz. */
export async function publishPost(p: PostRow, a: ThreadsAccount): Promise<string> {
  if (!a.replizAccountId) throw new Error('Akun belum terhubung ke Repliz');
  if (p.replizScheduleId) return p.status;
  const lint = lintUtas(fullText(p), p.topic);
  if (lint.gagal.length) { await update(p.id, { status: 'needs_edit', error: `Lint gagal: ${lint.gagal.join('; ')}` }); return 'needs_edit'; }
  const minAt = Date.now() + 3 * 60_000;
  const at = new Date(Math.max(p.scheduleAt ? new Date(p.scheduleAt).getTime() : 0, minAt));
  try {
    const s = await createSchedule({ accountId: a.replizAccountId, description: p.text, replies: (p.replies || []).filter(Boolean), scheduleAt: at.toISOString(), topic: p.topic || undefined });
    const id = scheduleIdOf(s);
    await update(p.id, { status: 'scheduled', replizScheduleId: id, scheduleAt: at, error: id ? '' : 'Repliz tidak mengembalikan ID jadwal' });
    await log('info', `studio:${a.name}`, `Postingan #${p.id} dijadwalkan di Repliz untuk ${at.toISOString()}`);
    return 'scheduled';
  } catch (e) {
    const m = (e as Error).message;
    // jawaban tidak pasti → jangan kirim ulang otomatis (bisa dobel); cek jadwal di Repliz
    const uncertain = e instanceof ReplizError && e.status === 0;
    await update(p.id, { status: 'failed', error: uncertain ? `Tidak pasti: ${m}. Cek jadwal di dashboard Repliz sebelum mengirim ulang.` : m });
    await log('error', `studio:${a.name}`, `Gagal menjadwalkan postingan #${p.id}: ${m}`);
    return 'failed';
  }
}

/** Batalkan jadwal di Repliz (bila ada) sebelum draf diubah/dihapus. */
export async function unschedule(p: PostRow) {
  if (p.replizScheduleId && p.status === 'scheduled') await deleteSchedule(p.replizScheduleId);
}

/** Samakan status postingan yang sudah dijadwalkan dengan Repliz. */
export async function syncScheduled(accountId: number) {
  const rows = await db.select().from(posts).where(and(eq(posts.accountId, accountId), eq(posts.status, 'scheduled')));
  for (const p of rows) {
    if (!p.replizScheduleId || (p.scheduleAt && new Date(p.scheduleAt).getTime() > Date.now())) continue;
    try {
      const s = await getSchedule(p.replizScheduleId);
      if (s.status === 'success') await update(p.id, { status: 'published', postUrl: s.postUrl || '' });
      else if (s.status === 'error') await update(p.id, { status: 'failed', error: s.errorMessage || 'Repliz gagal memposting' });
    } catch { /* coba lagi putaran berikutnya */ }
  }
}

/** Dipanggil webhook `schedule` Repliz. */
export async function applyScheduleEvent(scheduleId: string, status: string, errorMessage?: string, postUrl?: string) {
  if (!scheduleId) return 0;
  const patch = status === 'success'
    ? { status: 'published', postUrl: postUrl || '' }
    : status === 'error' ? { status: 'failed', error: errorMessage || 'Repliz gagal memposting' } : null;
  if (!patch) return 0;
  const rows = await db.update(posts).set({ ...patch, updatedAt: new Date() }).where(eq(posts.replizScheduleId, scheduleId)).returning({ id: posts.id });
  return rows.length;
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const olderThan = (d: Date | string | null | undefined, h: number) => !d || new Date(d).getTime() < Date.now() - h * 3600_000;

let running = false;
/** Langkah yang gagal ditunda 1 jam agar tidak menghabiskan kuota Repliz/AI tiap putaran. */
const backoff = new Map<string, number>();
const BACKOFF_MS = 60 * 60_000;
/** Pekerjaan berkala studio (dipanggil worker beberapa menit sekali). */
export async function studioTick() {
  if (running) return;
  running = true;
  try {
    const accounts = await db.select().from(threadsAccounts)
      .where(and(eq(threadsAccounts.postEnabled, true), eq(threadsAccounts.enabled, true)));
    for (const a of accounts) {
      if (!a.replizAccountId || !a.isConnected) continue;
      const src = `studio:${a.name}`;
      const step = async (name: string, fn: () => Promise<unknown>) => {
        const key = `${a.id}:${name}`;
        if ((backoff.get(key) || 0) > Date.now()) return;
        try { await fn(); backoff.delete(key); } catch (e) {
          backoff.set(key, Date.now() + BACKOFF_MS);
          await log('error', src, `${name}: ${(e as Error).message} (dicoba lagi 1 jam lagi)`);
        }
      };
      const [audit, viral, plan] = await Promise.all([latestInsight(a.id, 'audit'), latestInsight(a.id, 'viral'), latestInsight(a.id, 'plan')]);
      if (olderThan(audit?.createdAt, 24)) await step('Audit', () => runAudit(a));
      if (olderThan(viral?.createdAt, 24 * 7)) await step('Riset viral', () => runViral(a));
      if (olderThan(plan?.createdAt, 24 * 7)) await step('Rencana', () => runPlan(a));

      // draf baru, dan draf siap yang menunggu persetujuan diperiksa ulang berkala
      const due = await db.select().from(posts).where(and(eq(posts.accountId, a.id), or(
        eq(posts.status, 'draft'),
        and(eq(posts.status, 'ready'), or(isNull(posts.checkedAt), lte(posts.checkedAt, hoursAgo(RECHECK_HOURS)))),
      ))).limit(10);
      for (const p of due) await step(`Periksa #${p.id}`, () => reviewPost(p, a));

      // dry-run dimatikan → draf yang sudah siap langsung dijadwalkan
      if (!a.postDryRun) {
        const ready = await db.select().from(posts).where(and(eq(posts.accountId, a.id), eq(posts.status, 'ready'))).limit(10);
        for (const p of ready) await step(`Jadwalkan #${p.id}`, () => publishPost(p, a));
      }
      await step('Sinkron jadwal', () => syncScheduled(a.id));
    }
  } finally {
    running = false;
  }
}
