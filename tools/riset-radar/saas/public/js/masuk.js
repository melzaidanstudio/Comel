import { api } from './api.js';
import { cincin, formulir, h, lambang } from './dom.js';
import { pasang } from './kerangka.js';
import { segarkan } from './rute.js';

let info;
export async function masuk(signal, { baru = false, pesan = '', surel = '' } = {}) {
  info ??= await api('info').catch(() => null);
  if (signal.aborted) return;
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'email', inputMode: 'email', required: true, value: surel });
  const sandi = h('input', { id: 'sandi', type: 'password', autocomplete: baru ? 'new-password' : 'current-password', required: true, minLength: baru ? 10 : undefined, 'aria-describedby': baru ? 'ket-sandi' : undefined });
  const lihat = h('button', { type: 'button', className: 'lihat', textContent: 'Lihat', 'aria-label': 'Lihat sandi', onclick: () => {
    const buka = sandi.type === 'password';
    sandi.type = buka ? 'text' : 'password'; lihat.textContent = buka ? 'Tutup' : 'Lihat'; lihat.setAttribute('aria-label', buka ? 'Tutup sandi' : 'Lihat sandi');
  } });
  const nama = baru ? 'Buat akun' : 'Masuk';
  const tombol = h('button', { className: 'tombol utama besar', textContent: nama });
  const pindah = () => masuk(signal, { baru: !baru, surel: email.value });

  pasang('masuk', nama + ' · Riset Radar', h('main', { className: 'gerbang' },
    h('section', { className: 'janji' }, cincin(),
      h('p', { className: 'merek' }, lambang(), 'Riset Radar'),
      h('h1', { textContent: 'Temukan iklan affiliate Shopee yang bertahan lama.' }),
      h('p', { textContent: 'Ketik satu produk. Riset Radar membaca iklannya di Ad Library, lalu menandai yang layak Anda pelajari.' }),
      h('ul', { className: 'tanda' },
        h('li', {}, h('span', { className: 'contoh-batang', 'aria-hidden': 'true' }), h('b', { textContent: 'Lama tayang' }), 'Berapa hari iklan itu terus dibayar.'),
        h('li', {}, h('span', { className: 'contoh-label', textContent: 'Boost', 'aria-hidden': 'true' }), h('b', { textContent: 'Boost Shopee' }), 'Konten fanpage yang diiklankan Shopee.'),
        h('li', {}, h('span', { className: 'contoh-tumpuk', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('b', { textContent: 'Video yang sama' }), 'Satu video yang dipakai banyak fanpage.'))),
    h('section', { className: 'pintu' },
      formulir({ className: 'tumpukan', tombol, sibuk: baru ? 'Membuat akun…' : 'Memeriksa…', kirim: async () => { await api(baru ? 'daftar' : 'masuk', { email: email.value, password: sandi.value }); await segarkan(); } },
        h('h2', { textContent: nama }), pesan && h('p', { className: 'pudar', textContent: pesan }),
        h('div', { className: 'isian' }, h('label', { htmlFor: 'email', textContent: 'Email' }), email),
        h('div', { className: 'isian' }, h('label', { htmlFor: 'sandi', textContent: 'Sandi' }), h('div', { className: 'dengan-tombol' }, sandi, lihat), baru && h('p', { id: 'ket-sandi', className: 'pudar kecil', textContent: 'Minimal 10 karakter.' })),
        tombol),
      info?.signup
        ? h('p', { className: 'pudar' }, baru ? 'Sudah punya akun? ' : 'Belum punya akun? ', h('button', { type: 'button', className: 'teks', textContent: baru ? 'Masuk' : 'Buat akun', onclick: pindah }))
        : h('p', { className: 'pudar', textContent: 'Belum punya akun? Minta dibuatkan oleh pengelola Riset Radar.' }))));
  if (surel) sandi.focus();
}
