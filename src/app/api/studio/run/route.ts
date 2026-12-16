import { z } from 'zod';
import { body, HttpError, route } from '@/lib/api';
import { getAccount } from '@/lib/accounts';
import { runAudit, runPlan, runViral } from '@/lib/studio/reports';

const schema = z.object({ accountId: z.number().int().positive(), kind: z.enum(['audit', 'viral', 'plan']), writeDrafts: z.boolean().optional() });

/** Jalankan laporan sekarang (selain jadwal berkala). */
export const POST = route(async (req) => {
  const v = schema.parse(await body(req));
  const a = await getAccount(v.accountId);
  if (!a) throw new HttpError(404, 'Akun tidak ditemukan');
  if (v.kind === 'audit') return { ok: true, insight: await runAudit(a) };
  if (v.kind === 'viral') return { ok: true, insight: await runViral(a) };
  const r = await runPlan(a, { writeDrafts: v.writeDrafts });
  return { ok: true, insight: r.insight, drafts: r.drafts };
});
