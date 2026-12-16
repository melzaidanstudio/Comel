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
import { bersihkan, tandaiStruktur } from '../threads-skill/humanize';
import { askJson } from './ai';
import { RUMUS_TEXT } from './hooks';
import { lintPost } from './lint';
import { latestInsight, runAudit, runPlan, runViral } from './reports';

export const PASS_MIN = 60; // tiap pemeriksaan
export const PASS_AVG = 70; // rata-rata
export const RECHECK_HOURS = 6;

type Score = { skor: number; catatan: string };
export type Review = {
  lolos: boolean; plan: Score; viral: Score; audit: Score; rata: number;
  lint: ReturnType<typeof lintPost>; pola: string[]; rumus?: string; checkedAt: string;
};

const clampScore = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

/** Putusan dari skor + lint (murni, bisa dites). */
export function verdict(s: { plan: number; viral: number; audit: number }, lintGagal: number) {
  const rata = Math.round((s.plan + s.viral + s.audit) / 3);
  return { rata, lolos: !lintGagal && rata >= PASS_AVG && Math.min(s.plan, s.viral, s.audit) >= PASS_MIN };
}

async function update(id: number, patch: Partial<typeof posts.$inferInsert>) {
  await db.update(posts).set({ ...patch, updatedAt: new Date() }).where(eq(posts.id, id));
}

/** Periksa satu draf. Return status baru. */
export async function reviewPost(p: PostRow, a: ThreadsAccount): Promise<string> {
  const lint = lintPost(p.text, p.topic);
  const pola = tandaiStruktur(p.text).map((x) => x.nama);
  const [plan, viral, audit] = await Promise.all([latestInsight(a.id, 'plan'), latestInsight(a.id, 'viral'), latestInsight(a.id, 'audit')]);
  const persona = await effectivePersona(a.id);
  const provider = await resolveProvider(a.providerId);
  const ai = await askJson<{ plan?: Score; viral?: Score & { rumus?: string }; audit?: Score; perbaikan?: string; topik?: string }>(provider,
    `Kamu pemeriksa postingan Threads sebelum dijadwalkan, memakai tiga skill threads-skill:
- threads-plan: apakah cocok dengan rencana minggu ini (tipe, sudut spesifik bukan topik umum, tidak mengulang tema dua minggu terakhir, campuran tipe).
- threads-viral: apakah baris pertama memakai rumus hook yang sedang jalan di niche dan cukup kuat dibaca sekali lirik.
- threads-audit: apakah sejalan dengan yang terbukti jalan di akun ini (PERBANYAK) dan menghindari yang harus dihentikan (STOP).
Beri skor 0-100 per skill dan catatan singkat yang bisa ditindaklanjuti. Kalau datanya belum ada, nilai dengan prinsip skill itu dan katakan datanya belum ada.
Kalau ada skor di bawah ${PASS_MIN} atau rata-rata di bawah ${PASS_AVG}, tulis "perbaikan": versi baru maksimal 500 karakter yang memperbaiki catatan itu, tetap dalam suara akun, tanpa em dash, tanpa kata klise AI, tanpa mengarang angka. Kalau sudah bagus, "perbaikan" kosong.`,
    `Persona akun:\n${persona.soul.slice(0, 1500)}\n${persona.memory.slice(0, 800)}\n\nRencana minggu ini: ${plan ? JSON.stringify(plan.data.slot) : '(belum ada)'}\nSlot draf ini: ${p.slot ? JSON.stringify(p.slot) : '(ditulis manual)'}\nRiset viral: ${viral ? JSON.stringify({ rumus: viral.data.rumus, pola: viral.data.pola, hookUntukmu: viral.data.hookUntukmu }) : '(belum ada)'}\nAudit akun: ${audit ? JSON.stringify({ stop: audit.data.stop, perbanyak: audit.data.perbanyak, temuan: audit.data.temuan }) : '(belum ada)'}\n\nRumus hook:\n${RUMUS_TEXT}\n\nHasil lint: GAGAL ${JSON.stringify(lint.gagal)} · AWAS ${JSON.stringify(lint.awas)} · pola AI ${JSON.stringify(pola)}\n\nDraf (topic tag: ${p.topic || '-'}):\n"""${p.text}"""\n\nJSON: {"plan":{"skor":0,"catatan":""},"viral":{"skor":0,"catatan":"","rumus":"#n Nama"},"audit":{"skor":0,"catatan":""},"perbaikan":"","topik":""}`, 1600);

  const scores = { plan: clampScore(ai.plan?.skor), viral: clampScore(ai.viral?.skor), audit: clampScore(ai.audit?.skor) };
  const v = verdict(scores, lint.gagal.length);
  const review: Review = {
    lolos: v.lolos, rata: v.rata, lint, pola, rumus: ai.viral?.rumus, checkedAt: new Date().toISOString(),
    plan: { skor: scores.plan, catatan: String(ai.plan?.catatan || '') },
    viral: { skor: scores.viral, catatan: String(ai.viral?.catatan || '') },
    audit: { skor: scores.audit, catatan: String(ai.audit?.catatan || '') },
  };

  if (v.lolos) {
    await update(p.id, { review, checkedAt: new Date(), status: 'ready', revision: '', error: '' });
    if (!a.postDryRun) return publishPost({ ...p, status: 'ready' }, a);
    return 'ready';
  }
  const revision = bersihkan(String(ai.perbaikan || '')).text.slice(0, 500);
  const status = revision && revision !== p.text ? 'revision' : 'needs_edit';
  await update(p.id, { review, checkedAt: new Date(), status, revision: status === 'revision' ? revision : '' });
  return status;
}

/** Kirim draf yang lolos ke jadwal Repliz. */
export async function publishPost(p: PostRow, a: ThreadsAccount): Promise<string> {
  if (!a.replizAccountId) throw new Error('Akun belum terhubung ke Repliz');
  if (p.replizScheduleId) return p.status;
  const lint = lintPost(p.text, p.topic);
  if (lint.gagal.length) { await update(p.id, { status: 'needs_edit', error: `Lint gagal: ${lint.gagal.join('; ')}` }); return 'needs_edit'; }
  const minAt = Date.now() + 3 * 60_000;
  const at = new Date(Math.max(p.scheduleAt ? new Date(p.scheduleAt).getTime() : 0, minAt));
  try {
    const s = await createSchedule({ accountId: a.replizAccountId, description: p.text, scheduleAt: at.toISOString(), topic: p.topic || undefined });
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
