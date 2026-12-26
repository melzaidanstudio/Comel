import { alamat, api } from './api.js';
import { angka, cincin, formulir, h, ikon, kapan, lamaHari, pukul } from './dom.js';
import { kerangka } from './kerangka.js';
import { catat, ke, nanti, segarkan, tautan } from './rute.js';

const HIDUP = ['antre', 'berjalan'];
const SUMBER = {
  semua: ['Semua pengiklan', 'Mencakup konten yang di-boost Shopee dan iklan yang dipasang fanpage sendiri.'],
  shopee: ['Halaman Shopee', 'Hanya iklan yang dibayar Shopee. Pas untuk mencari konten yang di-boost.'],
};
const pilihan = (judul, nama, opsi, terpilih) => h('fieldset', { className: 'pilih' }, h('legend', { textContent: judul }),
  h('div', {}, opsi.map(([nilai, teks]) => h('label', {}, h('input', { type: 'radio', name: nama, value: nilai, checked: nilai === terpilih }), h('span', { textContent: teks })))));

function pencarian(me, signal) {
  const sisa = Math.max(0, me.paket.perHari - me.terpakai), jeda = me.diblokirSampai && new Date(me.diblokirSampai);
  // Bila riset belum bisa dimulai, alasannya menggantikan pilihan tepat di bawah kotak pencarian.
  const tahan = jeda ? [`Riset baru bisa dimulai lagi pukul ${pukul(jeda)}.`, 'Layanan data iklan sedang tidak tersedia. Kalau tidak mau menunggu, risetlah lewat Chrome Anda sendiri.']
    : !sisa && ['Kuota riset hari ini sudah habis.', `Paket ${me.paket.nama} mendapat ${me.paket.perHari} riset per hari dan terisi lagi pukul 00.00 WIB. Riset lewat Chrome tidak memakai kuota.`];
  if (jeda) nanti(signal, segarkan, Math.max(1000, jeda - Date.now() + 1000));

  const kata = h('input', { id: 'kata', type: 'search', required: true, minLength: 2, maxLength: 80, autocomplete: 'off', enterKeyHint: 'search', placeholder: 'contoh: rak dapur', disabled: !!tahan, 'aria-describedby': tahan ? 'tahan' : 'ket-sumber' });
  const tombol = h('button', { className: 'tombol gelap', textContent: 'Mulai riset', disabled: !!tahan });
  const ket = h('p', { id: 'ket-sumber', className: 'ket', textContent: SUMBER.semua[1] });
  const f = formulir({ className: 'cari', tombol, sibuk: 'Memulai…', kirim: async () => {
    const d = new FormData(f), r = await api('riset', { keyword: kata.value, scope: d.get('sumber'), maxAds: d.get('jumlah') });
    await ke('/riset/' + r.id);
  } },
  h('h1', {}, h('label', { htmlFor: 'kata', textContent: 'Produk apa yang mau diriset?' })),
  h('div', { className: 'kotak' }, ikon('cari'), kata, tombol),
  tahan ? h('div', { id: 'tahan', className: 'tahan' }, h('p', {}, h('b', { textContent: tahan[0] + ' ' }), tahan[1]), h('a', { className: 'tombol', ...tautan('/?impor=1') }, 'Riset lewat Chrome')) : [
    h('div', { className: 'opsi' },
      pilihan('Cari di', 'sumber', Object.entries(SUMBER).map(([k, v]) => [k, v[0]]), 'semua'),
      pilihan('Jumlah iklan', 'jumlah', [30, 60, 100, 200].filter((n) => n <= me.paket.maxAds).map((n) => [String(n), String(n)]), '60')),
    ket,
    h('p', { className: 'kuota' }, h('span', { className: 'meter', 'aria-hidden': 'true', var: { '--isi': `${(sisa / me.paket.perHari) * 100}%` } }), `Sisa ${angka(sisa)} dari ${angka(me.paket.perHari)} riset hari ini`)]);
  f.addEventListener('change', () => { ket.textContent = SUMBER[new FormData(f).get('sumber')]?.[1] || ''; });
  return { kata, el: h('section', { className: 'pita' }, h('div', { className: 'lebar' }, cincin(), f)) };
}

// ---------- daftar riset ----------
function singkat(r) {
  if (r.status === 'antre') return 'Menunggu giliran';
  if (r.status === 'berjalan') return r.found ? `Sedang berjalan, ${angka(r.found)} dari ${angka(r.max_ads)} iklan terbaca` : 'Sedang menghubungi Ad Library';
  if (r.status === 'diblokir') return 'Data iklan tidak tersedia, kuota tidak terpakai';
  if (r.status === 'gagal') return 'Berhenti di tengah jalan, kuota tidak terpakai';
  if (r.status === 'dibatalkan') return 'Dibatalkan';
  if (!r.found) return 'Tidak ada iklan yang ditemukan';
  const s = r.summary;
  if (!s) return `${angka(r.found)} iklan`;
  return s.kandidat ? `${angka(s.kandidat)} kandidat dari ${angka(r.found)} iklan${s.sejak ? `, terlama ${angka(lamaHari(s.sejak))} hari` : ''}` : `${angka(r.found)} iklan, belum ada kandidat`;
}
const barisRiset = (r) => {
  const sampul = r.summary?.sampul || [], hidup = HIDUP.includes(r.status);
  return h('li', {}, h('a', { className: 'sesi', ...tautan('/riset/' + r.id) },
    h('span', { className: 'tumpuk' + (sampul.length ? '' : ' kosong') + (hidup ? ' hidup' : '') }, sampul.length
      ? sampul.map((id) => h('img', { loading: 'lazy', alt: '', width: 45, height: 60, src: alamat.sampul(r.id, id) }))
      : hidup ? h('i') : ikon(r.source === 'impor' ? 'berkas' : r.status === 'selesai' ? 'cari' : 'silang')),
    h('span', { className: 'isi' }, h('b', { textContent: r.keyword }), h('span', { className: ['diblokir', 'gagal'].includes(r.status) ? 'soal' : 'pudar', textContent: singkat(r) })),
    h('span', { className: 'waktu pudar', textContent: (r.source === 'impor' ? 'Impor CSV · ' : '') + kapan(r.created_at) })));
};
const kosong = (kata) => h('li', { className: 'perdana' },
  h('p', {}, h('b', { textContent: 'Belum ada riset. ' }), 'Mulai dari satu produk yang ingin Anda promosikan, misalnya:'),
  h('p', { className: 'aksi' }, ['rak dapur', 'hijab instan', 'tisu wajah'].map((k) => h('button', { type: 'button', className: 'tombol kecil', textContent: k, onclick: () => { kata.value = k; kata.focus(); scrollTo({ top: 0, behavior: 'smooth' }); } }))));

// ---------- impor CSV ----------
function impor() {
  const berkas = h('input', { id: 'csv', type: 'file', accept: '.csv,text/csv', required: true });
  const nama = h('input', { id: 'nama', required: true, minLength: 2, maxLength: 80, autocomplete: 'off', placeholder: 'contoh: rak dapur' });
  const teks = h('span', { textContent: 'Pilih atau seret file CSV ke sini' }), tempat = h('label', { className: 'jatuh', htmlFor: 'csv' }, ikon('berkas'), teks, berkas);
  const tombol = h('button', { className: 'tombol utama', textContent: 'Impor CSV' });
  const lanjut = h('div', { className: 'tumpukan', hidden: true }, h('div', { className: 'isian' }, h('label', { htmlFor: 'nama', textContent: 'Nama riset' }), nama), tombol);
  const terpilih = () => { const f = berkas.files[0]; teks.textContent = f ? f.name : 'Pilih atau seret file CSV ke sini'; tempat.classList.toggle('terisi', !!f); lanjut.hidden = !f; if (f) nama.focus(); };
  berkas.addEventListener('change', terpilih);
  for (const [ev, on] of [['dragover', true], ['dragleave', false], ['drop', false]]) tempat.addEventListener(ev, (e) => { e.preventDefault(); tempat.classList.toggle('siap', on); if (ev === 'drop' && e.dataTransfer.files.length) { berkas.files = e.dataTransfer.files; terpilih(); } });
  return h('aside', { className: 'impor', tabIndex: -1, 'aria-labelledby': 'judul-impor' },
    h('h2', { id: 'judul-impor', textContent: 'Riset lewat Chrome Anda' }),
    h('p', { textContent: 'Pakai ekstensi saat kuota habis atau layanan data iklan terganggu. Hasilnya diimpor ke sini dan tidak memakai kuota.' }),
    h('ol', { className: 'cara' },
      h('li', {}, h('a', { href: alamat.ekstensi, download: 'riset-radar.zip', textContent: 'Unduh ekstensi' }), ' lalu ekstrak. Buka chrome://extensions, nyalakan Mode developer, klik “Load unpacked”, dan pilih foldernya. Cukup sekali.'),
      h('li', { textContent: 'Cari produk di Ad Library, lalu gulir seperti biasa.' }),
      h('li', { textContent: 'Klik “Unduh CSV” di panel ekstensi, lalu impor di bawah.' })),
    formulir({ className: 'tumpukan', tombol, sibuk: 'Mengimpor…', kirim: async () => {
      const f = berkas.files[0];
      if (f.size > 2.5e6) throw new Error('File terlalu besar. Batasnya 2,5 MB.');
      const r = await api('riset/impor', { keyword: nama.value, csv: await f.text() });
      await ke('/riset/' + r.id);
    } }, tempat, lanjut));
}

export async function beranda(me, signal, keImpor) {
  const semua = await api('riset');
  if (signal.aborted) return;
  const { kata, el } = pencarian(me, signal), daftar = h('ul', { className: 'daftar' }), kotak = impor();
  kerangka(me, 'beranda', 'Riset Radar', el, h('div', { className: 'lebar dua' }, h('section', {}, h('h2', { textContent: 'Riset terakhir' }), daftar), kotak));
  const isi = (rows) => {
    daftar.replaceChildren(...(rows.length ? rows.map(barisRiset) : [kosong(kata)]));
    if (rows.some((r) => HIDUP.includes(r.status))) nanti(signal, async () => { const baru = await api('riset').catch(() => rows); if (!signal.aborted) isi(baru); }, 4000);
  };
  isi(semua);
  if (keImpor) { kotak.focus(); catat('/'); }
  else if (matchMedia('(pointer: fine)').matches) kata.focus({ preventScroll: true });
}
