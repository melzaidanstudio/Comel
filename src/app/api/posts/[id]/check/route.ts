import { idOf, route } from '@/lib/api';
import { assertEditable, loadPost } from '@/lib/studio/api-helpers';
import { reviewPost } from '@/lib/studio/review';

/** Periksa sekarang (threads-plan / threads-viral / threads-audit + lint). */
export const POST = route(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { p, a } = await loadPost(await idOf(ctx));
  assertEditable(p.status);
  if (p.status === 'scheduled') return { status: p.status };
  return { status: await reviewPost(p, a) };
});
