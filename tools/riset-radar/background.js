// Sidik jari thumbnail (dHash 64 bit). Gambar dibaca di memori saja, tidak disimpan.
async function dhash(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.fbcdn.net')) throw new Error('host tidak diizinkan');
  const res = await fetch(u.href);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const bmp = await createImageBitmap(await res.blob());
  const c = new OffscreenCanvas(9, 8);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, 9, 8);
  bmp.close();
  const d = g.getImageData(0, 0, 9, 8).data;
  const lum = Array.from({ length: 72 }, (_, i) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
  // Thumbnail polos (hitam/putih) mirip dengan semua yang polos: jangan dipakai
  if (Math.max(...lum) - Math.min(...lum) < 16) return '';
  let hex = '';
  for (let y = 0; y < 8; y++) {
    let b = 0;
    for (let x = 0; x < 8; x++) b = (b << 1) | (lum[y * 9 + x] > lum[y * 9 + x + 1] ? 1 : 0);
    hex += b.toString(16).padStart(2, '0');
  }
  return hex;
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'hash') return;
  dhash(msg.url).then((hash) => reply({ hash }), (e) => reply({ error: String(e.message || e) }));
  return true;
});
