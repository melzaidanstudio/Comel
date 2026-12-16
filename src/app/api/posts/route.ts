import { desc, eq } from 'drizzle-orm';
import { body, HttpError, route } from '@/lib/api';
import { getAccount } from '@/lib/accounts';
import { db } from '@/lib/db';
import { posts } from '@/lib/db/schema';
import { postSchema } from '@/lib/validators';

export const GET = route(async (req) => {
  const accountId = Number(new URL(req.url).searchParams.get('accountId'));
  if (!accountId) throw new HttpError(400, 'accountId wajib');
  return db.select().from(posts).where(eq(posts.accountId, accountId)).orderBy(desc(posts.createdAt)).limit(200);
});

/** Draf baru (ditulis sendiri) → antre pemeriksaan otomatis. */
export const POST = route(async (req) => {
  const v = postSchema.parse(await body(req));
  if (!(await getAccount(v.accountId))) throw new HttpError(404, 'Akun tidak ditemukan');
  const [p] = await db.insert(posts).values({
    accountId: v.accountId, text: v.text, replies: v.replies || [], topic: v.topic, scheduleAt: v.scheduleAt ? new Date(v.scheduleAt) : null, status: 'draft', source: 'manual',
  }).returning();
  return p;
});
