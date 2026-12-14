import { eq } from 'drizzle-orm';
import { body, idOf, notFound, route } from '@/lib/api';
import { db } from '@/lib/db';
import { triggers } from '@/lib/db/schema';
import { triggerSchema } from '@/lib/validators';

type Ctx = { params: Promise<{ id: string }> };

export const PUT = route(async (req, ctx: Ctx) => {
  const id = await idOf(ctx);
  const v = triggerSchema.partial().parse(await body(req));
  const [cur] = await db.select().from(triggers).where(eq(triggers.id, id));
  if (!cur) throw notFound('Trigger');
  // kata Jelajah otomatis disusun ulang bila hal yang menentukannya berubah
  const resetExplore = (['instruction', 'queries', 'topicTags', 'matchExpr', 'tagAsSource', 'languages', 'accountId', 'providerId'] as const)
    .some((k) => k in v);
  const [t] = await db.update(triggers).set(resetExplore ? { ...v, autoQueriesAt: null } : v).where(eq(triggers.id, id)).returning();
  return t;
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  await db.delete(triggers).where(eq(triggers.id, await idOf(ctx)));
});
