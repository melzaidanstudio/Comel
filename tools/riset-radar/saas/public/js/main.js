import { api } from './api.js';
import { beranda } from './beranda.js';
import { h } from './dom.js';
import { keadaan, pasang } from './kerangka.js';
import { masuk } from './masuk.js';
import { mulai, segarkan } from './rute.js';
import { riset } from './riset.js';

let pernahMasuk = false;
mulai(async (url, signal) => {
  try {
    const me = await api('saya');
    if (signal.aborted) return;
    pernahMasuk = true;
    const id = url.pathname.match(/^\/riset\/([0-9a-f-]{36})$/)?.[1];
    await (id ? riset(me, id, signal) : beranda(me, signal, url.searchParams.has('impor')));
  } catch (e) {
    if (signal.aborted) return;
    if (e.kode === 401) return masuk(signal, { pesan: pernahMasuk ? 'Anda sudah keluar. Masuk lagi untuk melanjutkan.' : '' });
    pasang('riset', 'Riset Radar', h('main', { className: 'lebar riset' }, keadaan({ judul: 'Halaman ini gagal dimuat', isi: e.message, aksi: [h('button', { className: 'tombol utama', textContent: 'Muat ulang', onclick: segarkan })] })));
  }
});
