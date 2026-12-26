// Hasil satu riset: ringkasan, tiga tampilan, saringan jenis, dan urutan.
import { alamat } from './api.js';
import { angka, h, ikon, tanggal } from './dom.js';
import { catat, rute } from './rute.js';

const JENIS = {
  BOOST: ['Boost Shopee', 'Shopee mengiklankan konten milik fanpage ini.'],
  MANDIRI: ['Mandiri', 'Fanpage beriklan sendiri memakai link affiliate.'],
  TOKO: ['Toko', 'Linknya langsung ke toko di Shopee, biasanya milik penjual atau brand.'],
  SHOPEE: ['Iklan Shopee', 'Promosi dari Shopee sendiri.'],
  LAIN: ['Lainnya', 'Tidak mengarah ke Shopee.'],
};
const URUTAN = {
  kuat: ['Kandidat terkuat', (a, b) => b.pts - a.pts || (b.days ?? -1) - (a.days ?? -1)],
  lama: ['Paling lama tayang', (a, b) => (b.days ?? -1) - (a.days ?? -1)],
  baru: ['Paling baru tayang', (a, b) => (b.start ?? 0) - (a.start ?? 0)],
  fanpage: ['Paling banyak fanpage', (a, b) => b.pages - a.pages || (b.days ?? -1) - (a.days ?? -1)],
};
const LANGKAH = 30;
const nama = (a) => (a.label === 'BOOST' ? a.caption || 'Fanpage ' + a.slug : a.name || a.slug || 'Tanpa nama');
const diAdLibrary = (a) => 'https://www.facebook.com/ads/library/?id=' + encodeURIComponent(a.id);
const luar = (href, props, ...isi) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', ...props }, ...isi);
export const jenis = (a) => h('span', { className: 'jenis ' + a.label, textContent: JENIS[a.label][0] });
const batang = (hari, maks, henti) => h('span', { className: 'batang' + (henti ? ' henti' : ''), 'aria-hidden': 'true', var: { '--isi': `${hari == null ? 0 : Math.max(1.5, (hari / maks) * 100)}%` } });
const lamanya = (a) => (a.days == null ? 'Tanpa tanggal' : a.days === 0 ? 'Baru hari ini' : `${angka(a.days)} hari`);

function sampul(riset, a) {
  return luar(diAdLibrary(a), { className: 'sampul', tabIndex: -1, 'aria-hidden': 'true' }, a.sampul
    ? h('img', { loading: 'lazy', alt: '', width: 96, height: 128, src: alamat.sampul(riset, a.id) }) : ikon(a.type === 'video' ? 'putar' : 'gambar'), a.sampul && a.type === 'video' && h('span', { className: 'putar' }, ikon('putar')));
}

/** r: sesi riset; data: { rows, videos } dari server. Hasil: { ringkas, el }. */
export function hasil(r, { rows, videos }) {
  const kandidat = rows.filter((a) => a.kandidat), peta = new Map(rows.map((a) => [a.id, a])), adaSampul = rows.some((a) => a.sampul);
  const p = rute().searchParams;
  let lihat = ['kandidat', 'video', 'semua'].includes(p.get('lihat')) ? p.get('lihat') : kandidat.length ? 'kandidat' : 'semua';
  let saring = JENIS[p.get('jenis')] ? p.get('jenis') : '', urut = URUTAN[p.get('urut')] ? p.get('urut') : '', batas = LANGKAH;
  const el = h('div', { className: 'temuan' + (adaSampul ? '' : ' tanpa-sampul') });

  // ---------- satu iklan ----------
  function iklan(a, maks) {
    const teks = h('p', { className: 'teks', textContent: a.text });
    return h('li', { className: 'iklan' }, adaSampul && sampul(r.id, a),
      h('div', { className: 'pokok' },
        h('p', { className: 'siapa' }, jenis(a), h('b', { textContent: nama(a) })),
        a.text && teks,
        a.text && h('button', { type: 'button', className: 'teks-lanjut teks', hidden: true, 'aria-expanded': 'false', textContent: 'Selengkapnya', onclick: (e) => { const buka = teks.classList.toggle('penuh'); e.target.textContent = buka ? 'Ringkas' : 'Selengkapnya'; e.target.setAttribute('aria-expanded', String(buka)); } }),
        (a.kandidat || a.pages > 1 || a.variants > 1) && h('p', { className: 'ciri' },
          a.kandidat && h('span', { textContent: `Skor ${a.pts}/8` }),
          a.pages > 1 && h('button', { type: 'button', className: 'teks', textContent: `Dipakai ${angka(a.pages)} fanpage`, onclick: () => pindah({ lihat: 'video' }) }),
          a.variants > 1 && h('span', { textContent: `${angka(a.variants)} variasi` }))),
      h('div', { className: 'lama' }, h('strong', { textContent: lamanya(a) }), batang(a.days, maks, !a.active),
        h('span', { className: 'pudar', textContent: [a.start == null ? '' : `Sejak ${tanggal(a.start)}`, a.active ? '' : 'sudah berhenti'].filter(Boolean).join(', ') })),
      h('div', { className: 'aksi' }, a.produk && luar(a.produk, { className: 'tombol kecil lembut' }, 'Lihat produk', ikon('luar')), luar(diAdLibrary(a), { className: 'tombol kecil' }, 'Buka iklan', ikon('luar'))));
  }

  // ---------- satu video yang dipakai beberapa fanpage ----------
  function grup(v) {
    const semua = v.ids.map((id) => peta.get(id)).filter(Boolean).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity)), awal = semua[0];
    const wakil = semua.find((a) => a.sampul) || awal, maks = Math.max(1, ...semua.map((a) => a.days ?? 0));
    return h('li', { className: 'grup' }, adaSampul && sampul(r.id, wakil),
      h('div', { className: 'pokok' },
        h('h2', { textContent: `Dipakai ${angka(v.pages.length)} fanpage` }),
        h('p', { className: 'pudar', textContent: awal.start == null ? '' : `Pertama tayang ${tanggal(awal.start)} oleh ${nama(awal)}.` }),
        h('table', {}, h('thead', {}, h('tr', {}, ['Fanpage', 'Lama tayang', 'Iklan'].map((t) => h('th', { scope: 'col', textContent: t })))),
          h('tbody', {}, semua.map((a) => h('tr', {}, h('th', { scope: 'row' }, h('span', { textContent: nama(a) }), ' ', jenis(a)), h('td', {}, h('span', { className: 'dengan-batang' }, batang(a.days, maks, !a.active), h('span', { textContent: lamanya(a) + (a.active ? '' : ', berhenti') }))), h('td', {}, luar(diAdLibrary(a), { 'aria-label': `Buka iklan ${nama(a)}` }, 'Buka'))))))));
  }

  // ---------- kendali ----------
  function pindah(baru) {
    if (baru.lihat && baru.lihat !== lihat) { saring = ''; urut = ''; }
    ({ lihat = lihat, saring = saring, urut = urut } = baru);
    batas = baru.batas || LANGKAH;
    const s = new URLSearchParams(Object.entries({ lihat, jenis: saring, urut }).filter(([, v]) => v));
    catat('?' + s); gambar();
  }
  const tab = (kunci, teks, n) => h('a', { href: '?lihat=' + kunci, data: { kunci: 'tab-' + kunci }, 'aria-current': lihat === kunci && 'page', onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); pindah({ lihat: kunci }); } }, teks, h('span', { textContent: angka(n) }));
  const keping = (kunci, teks, n) => h('button', { type: 'button', className: 'keping', data: { kunci: 'jenis-' + kunci }, 'aria-pressed': String(saring === kunci), onclick: () => pindah({ saring: kunci }) }, teks, h('span', { textContent: angka(n) }));

  function gambar() {
    const fokus = document.activeElement?.dataset?.kunci, dasar = lihat === 'kandidat' ? kandidat : rows;
    const cara = urut || (lihat === 'kandidat' ? 'kuat' : 'lama');
    const isi = lihat === 'video' ? videos : dasar.filter((a) => !saring || a.label === saring).sort(URUTAN[cara][1]);
    const maks = Math.max(1, ...dasar.map((a) => a.days ?? 0)); // skala tetap walau disaring
    const ada = Object.keys(JENIS).map((k) => [k, dasar.filter((a) => a.label === k).length]).filter(([, n]) => n);
    const urutkan = h('select', { id: 'urut', data: { kunci: 'urut' }, onchange: (e) => pindah({ urut: e.target.value }) }, Object.entries(URUTAN).filter(([k]) => k !== 'kuat' || lihat === 'kandidat').map(([k, [t]]) => h('option', { value: k, textContent: t, selected: k === cara })));

    el.replaceChildren(...[
      h('nav', { className: 'tab', 'aria-label': 'Tampilan hasil' }, tab('kandidat', 'Kandidat', kandidat.length), tab('video', 'Video sama', videos.length), tab('semua', 'Semua iklan', rows.length)),
      lihat !== 'video' && isi.length + dasar.length > 0 && h('div', { className: 'alat' },
        ada.length > 1 && h('div', { className: 'saring', role: 'group', 'aria-label': 'Saring jenis iklan' }, keping('', 'Semua jenis', dasar.length), ada.map(([k, n]) => keping(k, JENIS[k][0], n))),
        h('div', { className: 'urut' }, h('label', { htmlFor: 'urut', textContent: 'Urutkan' }), h('span', { className: 'pilihan' }, urutkan, ikon('bawah')))),
      isi.length ? h('ul', { className: 'hasil' }, isi.slice(0, batas).map((x) => (lihat === 'video' ? grup(x) : iklan(x, maks))))
        : h('p', { className: 'hampa', textContent: lihat === 'video' ? 'Belum ada video yang dipakai lebih dari satu fanpage di hasil ini. Coba riset dengan jumlah iklan yang lebih banyak.' : 'Belum ada iklan affiliate yang menonjol di hasil ini. Lihat semua iklan, atau coba kata kunci yang lebih spesifik.' }),
      isi.length > batas && h('p', { className: 'lagi' }, h('button', { type: 'button', className: 'tombol', textContent: `Tampilkan ${angka(Math.min(LANGKAH, isi.length - batas))} lagi`, onclick: () => { batas += LANGKAH; gambar(); } }), h('span', { className: 'pudar', textContent: `${angka(batas)} dari ${angka(isi.length)}` })),
      h('details', { className: 'arti' }, h('summary', {}, 'Cara membaca hasil ini', ikon('bawah')),
        h('p', { textContent: 'Kandidat adalah iklan affiliate (Boost Shopee atau Mandiri) yang sudah aktif 14 hari, atau videonya dipakai 3 fanpage, atau di-boost Shopee sekaligus punya 3 variasi ke atas.' }),
        h('p', { textContent: 'Skor dihitung dari empat hal: masih aktif 30 hari ke atas (3 poin, atau 2 poin mulai 14 hari), video dipakai 5 fanpage ke atas (3 poin, atau 2 poin mulai 3 fanpage), punya 3 variasi ke atas (1 poin), dan di-boost Shopee (1 poin).' }),
        h('dl', {}, Object.values(JENIS).map(([t, d]) => [h('dt', { textContent: t }), h('dd', { textContent: d })])),
        h('p', { textContent: 'Iklan yang lama tayang biasanya menguntungkan pemasangnya, tetapi itu petunjuk, bukan bukti penjualan. Jumlah fanpage hanya dihitung dari iklan yang terbaca di riset ini.' })),
    ].filter(Boolean));
    if (fokus) el.querySelector(`[data-kunci="${fokus}"]`)?.focus({ preventScroll: true });
    ukur();
  }
  // "Selengkapnya" hanya muncul bila teksnya memang terpotong di lebar layar ini
  function ukur() {
    for (const p of el.querySelectorAll('p.teks:not(.penuh)')) p.nextElementSibling.hidden = p.scrollHeight <= p.clientHeight + 1;
  }
  new ResizeObserver(() => requestAnimationFrame(ukur)).observe(el);
  gambar();

  // ---------- kesimpulan satu kalimat ----------
  const tebal = (t) => h('strong', { textContent: t.replaceAll(' ', '\u00a0') }), lama = kandidat.reduce((m, a) => Math.max(m, a.days ?? 0), 0), banyak = videos[0]?.pages.length || 0;
  const ringkas = kandidat.length
    ? h('p', { className: 'ringkas' }, tebal(`${angka(kandidat.length)} dari ${angka(rows.length)} iklan`), ' layak dipelajari.', lama > 0 && [' Yang terlama sudah tayang ', tebal(`${angka(lama)} hari`), '.'], banyak > 1 && [' Satu video dipakai ', tebal(`${angka(banyak)} fanpage`), '.'])
    : h('p', { className: 'ringkas' }, `Dari ${angka(rows.length)} iklan, `, tebal('belum ada kandidat'), ' yang menonjol.');
  return { ringkas, el };
}
