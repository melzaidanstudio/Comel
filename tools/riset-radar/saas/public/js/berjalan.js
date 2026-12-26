// Tampilan selama riset berjalan. DOM-nya dibuat sekali lalu diperbarui, supaya fokus tidak hilang.
import { angka, h, ikon, pukul } from './dom.js';
import { jenis } from './hasil.js';

const LANGKAH = [['antre', 'Menunggu giliran'], ['buka', 'Menghubungi Ad Library'], ['baca', 'Menerima iklan'], ['cocok', 'Mengambil sampul dan mencocokkan video']];
const NS = 'http://www.w3.org/2000/svg';
const menit = (d) => `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`;

/** Layar radar: satu titik untuk tiap iklan yang sudah terbaca. */
function radar(max) {
  const titik = document.createElementNS(NS, 'svg'), jumlah = h('strong', { textContent: '0' });
  titik.setAttribute('viewBox', '-100 -100 200 200'); titik.setAttribute('aria-hidden', 'true');
  for (const r of [34, 64, 96]) { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', r); c.setAttribute('class', 'garis'); titik.append(c); }
  const el = h('div', { className: 'radar', role: 'img' }, h('div', { className: 'sapu' }), titik, h('p', {}, jumlah, h('span', { textContent: `dari ${angka(max)} iklan` })));
  let ada = 0;
  return { el, isi(n) {
    for (; ada < Math.min(n, max); ada++) { // sebaran sudut emas: rata di semua arah, makin penuh makin ke luar
      const jarak = 38 + 55 * Math.sqrt((ada + 0.5) / max), sudut = ada * 2.39996, c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', (jarak * Math.cos(sudut)).toFixed(1)); c.setAttribute('cy', (jarak * Math.sin(sudut)).toFixed(1)); c.setAttribute('r', max > 100 ? 2 : 2.8); c.setAttribute('class', 'titik');
      titik.append(c);
    }
    jumlah.textContent = angka(n);
    el.setAttribute('aria-label', `${n} dari ${max} iklan terbaca`);
  } };
}

export function berjalan(r, signal, batalkan) {
  const layarRadar = radar(r.max_ads), jam = h('span', { className: 'jam' }), putus = h('p', { className: 'soal', hidden: true, textContent: 'Koneksi terputus. Mencoba menyambung lagi…' });
  const langkah = LANGKAH.map(([, nama]) => h('li', {}, h('i', {}, ikon('cek')), h('div', {}, h('b', { textContent: nama }), h('span'))));
  const daftar = h('ul'), tunggu = h('p', { className: 'pudar', textContent: 'Iklan muncul di sini begitu diterima.' });
  let mulai = 0, isi = '';
  const detak = setInterval(() => { if (mulai) jam.textContent = 'Berjalan ' + menit(Math.round((Date.now() - mulai) / 1000)); }, 1000);
  signal.addEventListener('abort', () => clearInterval(detak), { once: true });

  const el = h('div', { className: 'langsung' },
    h('section', { className: 'kerja' }, layarRadar.el, h('ol', { className: 'langkah' }, langkah),
      h('div', { className: 'aksi' }, h('button', { className: 'tombol', textContent: 'Batalkan riset', onclick: batalkan }), jam), putus,
      h('p', { className: 'pudar kecil', textContent: 'Halaman ini boleh ditutup. Riset tetap berjalan dan hasilnya muncul di beranda.' })),
    h('section', { className: 'masukan' }, h('h2', { textContent: 'Baru masuk' }), tunggu, daftar));

  return { el, putus: (ya) => { putus.hidden = !ya; }, perbarui(r) {
    putus.hidden = true;
    const kini = r.status === 'antre' ? 0 : Math.max(1, LANGKAH.findIndex(([k]) => k === r.langkah));
    const rinci = [r.tunggu ? `Layanan data iklan sedang tidak tersedia. Mulai sendiri pukul ${pukul(r.tunggu)}.` : r.posisi > 1 ? `Nomor ${r.posisi} di antrean` : 'Sebentar lagi mulai', 'Menunggu iklan pertama', `${angka(r.found)} dari ${angka(r.max_ads)} iklan`, 'Tahap terakhir'][kini];
    langkah.forEach((li, i) => { li.className = i < kini ? 'lewat' : i === kini ? 'kini' : ''; li.toggleAttribute('aria-current', i === kini); if (i === kini) li.setAttribute('aria-current', 'step'); li.querySelector('span').textContent = i === kini ? rinci : ''; });
    layarRadar.isi(r.found);
    layarRadar.el.classList.toggle('diam', kini === 0);
    if (r.status === 'berjalan') mulai = Date.now() - r.detik * 1000;
    const baru = r.summary?.baru || [], kunci = baru.map((a) => a.id).join();
    if (kunci !== isi) {
      isi = kunci; tunggu.hidden = baru.length > 0;
      daftar.replaceChildren(...baru.map((a) => h('li', {}, h('p', {}, jenis(a), h('b', { textContent: a.nama || 'Tanpa nama' })), a.teks && h('p', { className: 'pudar', textContent: a.teks }))));
    }
    document.title = (kini === 0 ? 'Antre' : `${r.found}/${r.max_ads}`) + ` · ${r.keyword}`;
  } };
}
