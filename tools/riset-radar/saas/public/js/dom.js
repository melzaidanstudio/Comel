// Alat bantu DOM. Semua teks masuk lewat textContent, jadi isi iklan orang lain tidak pernah menjadi HTML.
export function h(tag, props = {}, ...isi) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'var') for (const [nama, nilai] of Object.entries(v)) e.style.setProperty(nama, nilai);
    else if (k === 'data') Object.assign(e.dataset, v);
    else if (k in e && !k.startsWith('aria')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...isi.flat(Infinity).filter((x) => x !== undefined && x !== null && x !== false));
  return e;
}

// ---------- gambar garis ----------
const svg = (isi) => { const t = document.createElement('template'); t.innerHTML = isi; return t.content.firstElementChild; }; // hanya untuk teks tetap di berkas ini
const GARIS = {
  cari: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  kembali: '<path d="M19.5 12h-15m6-6-6 6 6 6"/>',
  luar: '<path d="M13.5 4.5h6v6m0-6-8.5 8.5M18 14v5.5H4.5V6H10"/>',
  unduh: '<path d="M12 4v11m-5-4.5 5 5 5-5M4.5 20h15"/>',
  ulang: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3.5v5h-5"/>',
  hapus: '<path d="M4.5 7h15M9.5 7V4.5h5V7m3 0-.8 12.5H7.3L6.5 7M10 11v5m4-5v5"/>',
  berkas: '<path d="M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4M9.5 12.5h5m-5 3.5h5"/>',
  cek: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  silang: '<path d="m6 6 12 12M18 6 6 18"/>',
  mata: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  putar: '<path d="M8.5 6v12l9.5-6z"/>',
  gambar: '<path d="M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17"/><circle cx="15.5" cy="9" r="1.3"/>',
  bawah: '<path d="m6 9.5 6 6 6-6"/>',
};
export const ikon = (nama) => svg(`<svg class="ikon" viewBox="0 0 24 24" aria-hidden="true">${GARIS[nama]}</svg>`);
export const lambang = () => svg('<svg class="lambang" viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5"><circle cx="32" cy="32" r="26" opacity=".35"/><circle cx="32" cy="32" r="13.5" opacity=".6"/></g><path d="M32 32 51 13" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><circle cx="45" cy="45" r="5.5" fill="currentColor"/><circle cx="32" cy="32" r="5" fill="currentColor"/></svg>');
export const cincin = () => svg('<svg class="cincin" viewBox="0 0 600 600" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="300" cy="300" r="70"/><circle cx="300" cy="300" r="150"/><circle cx="300" cy="300" r="225"/><circle cx="300" cy="300" r="297"/></g><path d="M300 300 510 90A297 297 0 0 1 597 300Z" fill="currentColor" opacity=".55"/><g fill="currentColor"><circle cx="412" cy="216" r="9"/><circle cx="178" cy="248" r="7"/><circle cx="236" cy="430" r="9"/><circle cx="470" cy="392" r="7"/><circle cx="330" cy="92" r="7"/></g></svg>');

// ---------- angka dan tanggal ----------
export const angka = (n) => Number(n).toLocaleString('id-ID');
export const tanggal = (t) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export function kapan(t) {
  const d = new Date(t), kini = new Date(), jam = pukul(d);
  const hari = Math.round((new Date(kini).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (hari === 0) return `Hari ini, ${jam}`;
  if (hari === 1) return `Kemarin, ${jam}`;
  return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', ...(d.getFullYear() === kini.getFullYear() ? {} : { year: 'numeric' }) })}, ${jam}`;
}
export const pukul = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
export const lamaHari = (sejak) => Math.max(0, Math.floor((Date.now() - sejak) / 864e5));

// ---------- pesan singkat dan konfirmasi ----------
let hilang;
export function kabar(teks, galat = false) {
  const k = document.getElementById('kabar');
  clearTimeout(hilang);
  k.replaceChildren(h('p', { className: galat ? 'galat' : '', textContent: teks }));
  hilang = setTimeout(() => k.replaceChildren(), galat ? 8000 : 4500);
}
export function tanya({ judul, isi, ya, tidak = 'Batal' }) {
  return new Promise((jawab) => {
    const d = h('dialog', { className: 'dialog', 'aria-labelledby': 'judul-dialog' },
      h('h2', { id: 'judul-dialog', textContent: judul }), h('p', { textContent: isi }),
      h('form', { method: 'dialog', className: 'aksi' }, h('button', { className: 'tombol', value: '', textContent: tidak }), h('button', { className: 'tombol bahaya', value: 'ya', textContent: ya })));
    d.addEventListener('close', () => { d.remove(); jawab(d.returnValue === 'ya'); });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(''); }); // klik di luar kotak
    document.body.append(d); d.showModal();
  });
}

/** Form dengan pesan galat di dekat tombol dan penjaga klik ganda. */
export function formulir({ className, tombol, sibuk, kirim }, ...isi) {
  const galat = h('p', { className: 'galat', role: 'alert', hidden: true });
  const f = h('form', { className, onsubmit: async (e) => {
    e.preventDefault();
    if (tombol.disabled) return;
    const asli = [...tombol.childNodes];
    tombol.disabled = true; tombol.replaceChildren(sibuk); galat.hidden = true;
    try { await kirim(); } catch (x) { galat.textContent = x.message; galat.hidden = false; }
    tombol.disabled = false; tombol.replaceChildren(...asli);
  } }, isi, galat);
  return f;
}
