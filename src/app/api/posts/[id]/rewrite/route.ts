import { HttpError, idOf, route } from '@/lib/api';
import { loadPost } from '@/lib/studio/api-helpers';
import { rewritePost } from '@/lib/studio/review';

/** Tulis ulang draf jadi utas HEIA (hook + empati, isi, aksi, CTA). Hasilnya revisi yang menunggu persetujuan. */
export const POST = route(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const { p, a } = await loadPost(await idOf(ctx));
  if (['scheduled', 'published'].includes(p.status)) throw new HttpError(409, 'Postingan sudah terjadwal/terbit. Edit dulu untuk membatalkan jadwalnya.');
  return { status: await rewritePost(p, a) };
});
