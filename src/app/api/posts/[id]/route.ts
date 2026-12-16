import { eq } from 'drizzle-orm';
import { body, idOf, route } from '@/lib/api';
import { db } from '@/lib/db';
import { posts } from '@/lib/db/schema';
import { assertEditable, loadPost } from '@/lib/studio/api-helpers';
import { unschedule } from '@/lib/studio/review';
import { postSchema } from '@/lib/validators';

type Ctx = { params: Promise<{ id: string }> };

/** Ubah draf → jadwal di Repliz (bila ada) dibatalkan dan draf diperiksa ulang. */
export const PUT = route(async (req, ctx: Ctx) => {
  const { p } = await loadPost(await idOf(ctx));
  assertEditable(p.status);
  const v = postSchema.omit({ accountId: true }).partial().parse(await body(req));
  await unschedule(p);
  const [row] = await db.update(posts).set({
    ...(v.text !== undefined ? { text: v.text } : {}),
    ...(v.replies !== undefined ? { replies: v.replies } : {}),
    ...(v.topic !== undefined ? { topic: v.topic } : {}),
    ...(v.scheduleAt !== undefined ? { scheduleAt: v.scheduleAt ? new Date(v.scheduleAt) : null } : {}),
    status: 'draft', revision: '', revisionReplies: [], replizScheduleId: '', error: '', updatedAt: new Date(),
  }).where(eq(posts.id, p.id)).returning();
  return row;
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { p } = await loadPost(await idOf(ctx));
  await unschedule(p);
  await db.delete(posts).where(eq(posts.id, p.id));
});
