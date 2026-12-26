import sharp from 'sharp';

const PIXELS = { limitInputPixels: 40e6 };
/** Sampul kecil (±10 KB) untuk ditampilkan di hasil. Selalu dikodekan ulang, tidak pernah meneruskan berkas asli. */
export const cover = (buf) => sharp(buf, PIXELS).rotate().resize(270, 360, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 70, mozjpeg: true }).toBuffer();

/** Sidik jari thumbnail (dHash 64 bit), sama dengan background.js di ekstensi. */
export async function dhash(buf) {
  const px = await sharp(buf, PIXELS).flatten({ background: '#000' }).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  if (Math.max(...px) - Math.min(...px) < 16) return '';
  let hex = '';
  for (let y = 0; y < 8; y++) {
    let b = 0;
    for (let x = 0; x < 8; x++) b = (b << 1) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0);
    hex += b.toString(16).padStart(2, '0');
  }
  return hex;
}
export async function fetchThumb(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.fbcdn.net')) throw new Error('host thumbnail tidak diizinkan');
  const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok || +(r.headers.get('content-length') || 0) > 5e6) throw new Error('thumbnail gagal');
  return Buffer.from(await r.arrayBuffer());
}
