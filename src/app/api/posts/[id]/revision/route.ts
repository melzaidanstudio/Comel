import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { body, HttpError, idOf, route } from '@/lib/api';
import { db } from '@/lib/db';
import { posts } from '@/lib/db/schema';
import { loadPost } from '@/lib/studio/api-helpers';

const schema = z.object({ action: z.enum(['accept', 'reject']) });

/** Terima revisi AI (teks diganti lalu diperiksa ulang) atau tolak (draf ditahan untuk diedit sendiri). */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { action } = schema.parse(await body(req));
  const { p } = await loadPost(await idOf(ctx));
  if (p.status !== 'revision' || !p.revision) throw new HttpError(409, 'Tidak ada revisi yang menunggu');
  const patch = action === 'accept'
    ? { text: p.revision, replies: p.revisionReplies || [], revision: '', revisionReplies: [], status: 'draft', checkedAt: null }
    : { revision: '', revisionReplies: [], status: 'needs_edit' };
  const [row] = await db.update(posts).set({ ...patch, updatedAt: new Date() }).where(eq(posts.id, p.id)).returning();
  return row;
});
