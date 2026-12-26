import { api } from './api.js';
import { angka, h, ikon, lambang } from './dom.js';
import { segarkan, tautan } from './rute.js';

const app = document.getElementById('app');
const merek = () => h('a', { className: 'merek', ...tautan('/') }, lambang(), 'Riset Radar');

function akun(me) {
  const sisa = Math.max(0, me.paket.perHari - me.terpakai);
  return h('details', { className: 'akun' },
    h('summary', {}, h('span', { className: 'sembunyi', textContent: 'Akun ' }), h('span', { className: 'inisial', textContent: me.email[0].toUpperCase(), 'aria-hidden': 'true' }), h('span', { className: 'surel', textContent: me.email }), ikon('bawah')),
    h('div', { className: 'menu' },
      h('p', { className: 'surel-penuh', textContent: me.email }),
      h('p', { className: 'pudar', textContent: `Paket ${me.paket.nama}. Sisa ${angka(sisa)} dari ${angka(me.paket.perHari)} riset hari ini.` }),
      h('button', { className: 'tombol', textContent: 'Keluar', onclick: async () => { await api('keluar', {}).catch(() => {}); segarkan(); } })));
}

/** Pasang satu halaman penuh. nama dipakai CSS untuk warna kepala halaman. */
export function pasang(nama, judul, ...isi) {
  document.body.dataset.halaman = nama;
  document.title = judul;
  document.querySelector('meta[name="theme-color"]').content = nama === 'riset' ? '#fff5e3' : '#ff8c21';
  app.replaceChildren(...isi);
}
export const kerangka = (me, nama, judul, ...isi) => pasang(nama, judul,
  h('header', { className: 'atas' }, h('div', { className: 'lebar' }, merek(), akun(me))), h('main', {}, isi));

/** Kotak untuk keadaan tanpa hasil: apa yang terjadi dan apa yang bisa dilakukan. */
export const keadaan = ({ judul, isi, aksi = [], kecil }) => h('section', { className: 'keadaan' }, h('h2', { textContent: judul }), h('p', { textContent: isi }), aksi.length > 0 && h('div', { className: 'aksi' }, aksi), kecil && h('p', { className: 'pudar kecil', textContent: kecil }));

addEventListener('click', (e) => { for (const d of document.querySelectorAll('.akun[open]')) if (!d.contains(e.target)) d.open = false; });
addEventListener('keydown', (e) => { const d = e.key === 'Escape' && document.querySelector('.akun[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });
