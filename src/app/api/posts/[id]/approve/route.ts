import { HttpError, idOf, route } from '@/lib/api';
import { loadPost } from '@/lib/studio/api-helpers';
import { publishPost } from '@/lib/studio/review';

/** Setujui draf yang sudah lolos → kirim ke jadwal Repliz. */
export const POST = route(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { p, a } = await loadPost(await idOf(ctx));
  if (p.status !== 'ready') throw new HttpError(409, 'Hanya draf yang sudah lolos pemeriksaan yang bisa disetujui');
  return { status: await publishPost(p, a) };
});
