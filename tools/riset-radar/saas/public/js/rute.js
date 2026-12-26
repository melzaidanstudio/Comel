// Navigasi tanpa memuat ulang halaman. Jalur disimpan di sini; riwayat browser hanya mengikuti.
let jalur = location.pathname + location.search, halaman, batal;
const lengkap = (tujuan) => { const u = new URL(tujuan, 'http://x' + jalur); return u.pathname + u.search; };

export const rute = () => new URL('http://x' + jalur);

/** Tampilkan ulang halaman sekarang. Halaman lama diberi tahu lewat signal supaya berhenti bekerja. */
export function segarkan() {
  batal?.abort(); batal = new AbortController();
  return halaman(rute(), batal.signal);
}
export function ke(tujuan) {
  jalur = lengkap(tujuan);
  history.pushState(null, '', jalur); scrollTo(0, 0);
  return segarkan();
}
/** Simpan pilihan tampilan di alamat tanpa memuat ulang isinya. */
export function catat(tujuan) { jalur = lengkap(tujuan); history.replaceState(null, '', jalur); }

export function mulai(fn) {
  halaman = fn;
  addEventListener('popstate', () => { jalur = location.pathname + location.search; segarkan(); });
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[data-ke]');
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); ke(a.dataset.ke);
  });
  return segarkan();
}
/** Jalankan fn nanti, kecuali halamannya sudah ditinggalkan. */
export function nanti(signal, fn, ms) {
  const t = setTimeout(() => { if (!signal.aborted) fn(); }, ms);
  signal.addEventListener('abort', () => clearTimeout(t), { once: true });
  return t;
}
export const tautan = (tujuan) => ({ href: tujuan, data: { ke: tujuan } });
