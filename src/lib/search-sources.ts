import { ReplizError } from './repliz';

/** Error tingkat akun/paket (kunci salah, paket, limit): sumber lain pasti gagal juga. */
export const isAccountLevel = (e: unknown) => e instanceof ReplizError && [401, 402, 403, 429].includes(e.status);
/** Repliz tidak menjawab (timeout/jaringan), sesudah percobaan ulang di klien Repliz. */
export const isNetworkError = (e: unknown) => e instanceof ReplizError && e.status === 0;

/** Sekian sumber berturut-turut gagal karena jaringan = Repliz sedang tidak stabil; sisa sumber dilewati. */
export const MAX_NETWORK_FAILS = 2;

/**
 * Jalankan pencarian per sumber (kata kunci / topic tag). Satu sumber yang gagal tidak membatalkan
 * sumber lain; error tingkat akun menghentikan semuanya. Bila Repliz berulang kali tidak menjawab,
 * sisa sumber dilewati supaya putaran tidak menggantung dan kuota tidak terbuang.
 */
export async function searchSources<S extends { label: string }, R>(sources: S[], search: (src: S) => Promise<R>) {
  const found: Array<{ src: S; result: R }> = [];
  const errors: string[] = [];
  let netFails = 0;
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    try {
      found.push({ src, result: await search(src) });
      netFails = 0;
    } catch (e) {
      if (isAccountLevel(e)) throw e;
      errors.push(`"${src.label}": ${(e as Error).message}`);
      if (isNetworkError(e) && ++netFails >= MAX_NETWORK_FAILS) {
        const rest = sources.length - i - 1;
        if (rest) errors.push(`Repliz sedang tidak stabil: ${rest} sumber lain dilewati di putaran ini`);
        break;
      }
    }
  }
  return { found, errors };
}
