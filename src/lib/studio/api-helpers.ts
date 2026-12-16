import { eq } from 'drizzle-orm';
import { HttpError, notFound } from '../api';
import { getAccount } from '../accounts';
import { db } from '../db';
import { posts } from '../db/schema';

export async function loadPost(id: number) {
  const [p] = await db.select().from(posts).where(eq(posts.id, id));
  if (!p) throw notFound('Postingan');
  const a = await getAccount(p.accountId);
  if (!a) throw notFound('Akun');
  return { p, a };
}

export function assertEditable(status: string) {
  if (status === 'published') throw new HttpError(409, 'Postingan sudah terbit, tidak bisa diubah');
}
