import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from './db';
import { threadsAccounts, triggers } from './db/schema';
import { syncAllAccounts, updateAccount } from './accounts';
import { cleanupActions } from './actions';
import { runReplyJob, runTrigger } from './engine';
import { resolveActiveHours, withinActiveHours } from './hours';
import { log } from './logger';
import { getSettings } from './settings';
import { studioTick } from './studio/review';

const TICK_MS = 20_000;
let ticking = false;

/** Klaim pekerjaan yang jatuh tempo secara atomik (aman walau ada lebih dari satu worker). */
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const settings = await getSettings();

    const due = await db.update(triggers)
      .set({ nextRunAt: sql`now() + (greatest(${triggers.intervalMinutes}, 1) * interval '1 minute')` })
      .where(and(eq(triggers.enabled, true), or(isNull(triggers.nextRunAt), lte(triggers.nextRunAt, sql`now()`))))
      .returning();
    for (const t of due) {
      if (settings.paused) continue;
      try { // satu pekerjaan bermasalah tidak boleh menghentikan yang lain
        const hours = resolveActiveHours(t.activeHours, settings);
        if (!withinActiveHours(hours, settings.timezone)) {
          await db.update(triggers).set({ lastStatus: `di luar jam aktif (${hours})` }).where(eq(triggers.id, t.id));
          continue;
        }
        runTrigger(t.id).catch(async (e) => {
          await log('error', `trigger:${t.name}`, e.message);
          await db.update(triggers).set({ lastRunAt: new Date(), lastStatus: `ERROR: ${String(e.message).slice(0, 200)}` }).where(eq(triggers.id, t.id));
        });
      } catch (e) {
        await log('error', `trigger:${t.name}`, (e as Error).message);
      }
    }

    const dueAcc = await db.update(threadsAccounts)
      .set({ nextReplyAt: sql`now() + (greatest(${threadsAccounts.replyIntervalMinutes}, 5) * interval '1 minute')` })
      .where(and(eq(threadsAccounts.enabled, true), eq(threadsAccounts.replyEnabled, true),
        or(isNull(threadsAccounts.nextReplyAt), lte(threadsAccounts.nextReplyAt, sql`now()`))))
      .returning();
    for (const a of dueAcc) {
      if (settings.paused) continue;
      try {
        const hours = resolveActiveHours(a.replyActiveHours, settings);
        if (!withinActiveHours(hours, settings.timezone)) {
          await updateAccount(a.id, { lastReplyStatus: `di luar jam aktif (${hours})` });
          continue;
        }
        runReplyJob(a.id).catch(async (e) => {
          await log('error', `balas:${a.name}`, e.message);
          await updateAccount(a.id, { lastReplyStatus: `ERROR: ${String(e.message).slice(0, 200)}` });
        });
      } catch (e) {
        await log('error', `balas:${a.name}`, (e as Error).message);
      }
    }
  } catch (e) {
    await log('error', 'scheduler', (e as Error).message);
  } finally {
    ticking = false;
  }
}

/** Status koneksi akun di Repliz bisa berubah (token kedaluwarsa, akun dihapus) → samakan tiap jam. */
async function syncAccounts() {
  await cleanupActions().catch((e) => log('warn', 'scheduler', `Bersih-bersih riwayat gagal: ${(e as Error).message}`));
  try {
    const r = await syncAllAccounts();
    if (r.missing) await log('warn', 'scheduler', `${r.missing} akun tidak ditemukan di Repliz`);
  } catch (e) {
    // Repliz belum dikonfigurasi atau sedang gangguan → coba lagi nanti
    if (!/belum terhubung/.test((e as Error).message)) await log('warn', 'scheduler', `Sinkron akun Repliz gagal: ${(e as Error).message}`);
  }
}

export function startScheduler() {
  setInterval(() => { void syncAccounts(); }, 3600_000);
  setTimeout(() => { void syncAccounts(); }, 5000);
  setInterval(tick, TICK_MS);
  setTimeout(tick, 3000);
  // studio postingan: laporan berkala, pemeriksaan draf, penjadwalan, sinkron status
  const studio = () => { studioTick().catch((e) => log('error', 'studio', (e as Error).message)); };
  setInterval(studio, 5 * 60_000);
  setTimeout(studio, 60_000);
  void log('info', 'scheduler', 'Penjadwal berjalan');
}
