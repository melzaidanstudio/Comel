import { HttpError, route } from '@/lib/api';
import { latestInsight } from '@/lib/studio/reports';

/** Laporan terbaru: audit, riset viral, rencana. */
export const GET = route(async (req) => {
  const accountId = Number(new URL(req.url).searchParams.get('accountId'));
  if (!accountId) throw new HttpError(400, 'accountId wajib');
  const [audit, viral, plan] = await Promise.all([latestInsight(accountId, 'audit'), latestInsight(accountId, 'viral'), latestInsight(accountId, 'plan')]);
  return { audit, viral, plan };
});
