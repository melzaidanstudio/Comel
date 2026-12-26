import { alamat, api } from './api.js';
import { berjalan } from './berjalan.js';
import { angka, h, ikon, kabar, kapan, pukul, tanya } from './dom.js';
import { hasil } from './hasil.js';
import { keadaan, kerangka } from './kerangka.js';
import { ke, nanti, segarkan, tautan } from './rute.js';

const HIDUP = ['antre', 'berjalan'];
/** Jalankan aksi tombol; galatnya tampil sebagai pesan singkat. */
const coba = (fn) => async (e) => {
  const b = e?.currentTarget; if (b) b.disabled = true;
  try { await fn(); } catch (x) { if (x.kode === 401) return segarkan(); kabar(x.message, true); }
  if (b) b.disabled = false;
};

export async function riset(me, id, signal) {
  const isi = h('div', { className: 'lebar riset' });
  let layar;
  const batalkan = coba(async () => {
    if (!await tanya({ judul: 'Batalkan riset ini?', isi: 'Iklan yang sudah terbaca tidak disimpan, dan kuotanya tetap terpakai kalau browser sudah mulai bekerja.', ya: 'Batalkan riset', tidak: 'Lanjutkan' })) return;
    await api(`riset/${id}/batal`, {}); await muat();
  });
  const ulangi = (r) => coba(async () => { const b = await api('riset', { keyword: r.keyword, scope: r.scope, maxAds: r.max_ads }); await ke('/riset/' + b.id); });
  const hapus = (r) => coba(async () => {
    if (!await tanya({ judul: `Hapus riset “${r.keyword}”?`, isi: `${r.found ? `${angka(r.found)} iklan beserta sampulnya ikut terhapus` : 'Riset ini hilang dari daftar'} dan tidak bisa dikembalikan. Kuota hari ini tidak bertambah.`, ya: 'Hapus riset' })) return;
    await api('riset/' + id, undefined, 'DELETE'); await ke('/'); kabar('Riset dihapus.');
  });

  const kepala = (r, ...aksi) => [
    h('a', { className: 'balik', ...tautan('/') }, ikon('kembali'), 'Semua riset'),
    h('div', { className: 'judul' }, h('div', {}, h('h1', { textContent: r.keyword }),
      h('p', { className: 'pudar', textContent: [r.source === 'impor' ? 'Impor CSV' : r.scope === 'shopee' ? 'Halaman Shopee' : 'Semua pengiklan', kapan(r.created_at), r.status === 'selesai' && r.found > 0 && `${angka(r.found)} iklan terbaca`].filter(Boolean).join(' · ') })), h('div', { className: 'aksi' }, aksi))];
  const tombolUlang = (r, utama) => r.source === 'browser' && h('button', { className: 'tombol' + (utama ? ' utama' : ''), onclick: ulangi(r) }, ikon('ulang'), utama ? 'Coba lagi' : 'Riset ulang');
  const tombolHapus = (r) => h('button', { className: 'tombol polos', 'aria-label': 'Hapus riset', onclick: hapus(r) }, ikon('hapus'), h('span', { textContent: 'Hapus' }));
  const keImpor = (utama) => h('a', { className: 'tombol' + (utama ? ' utama' : ''), ...tautan('/?impor=1') }, 'Riset lewat Chrome');
  const layarTerakhir = (r) => r.has_shot && h('details', { className: 'arti' }, h('summary', {}, 'Layar terakhir browser', ikon('bawah')), h('img', { className: 'layar', loading: 'lazy', width: 1366, height: 900, alt: 'Tangkapan layar terakhir browser di server', src: alamat.layar(id, r.versi) }));

  async function selesai({ riset: r, hasil: data }) {
    document.title = `${r.keyword} · Riset Radar`;
    if (r.status === 'selesai' && data.rows.length) {
      const t = hasil(r, data);
      return isi.replaceChildren(...kepala(r, h('a', { className: 'tombol', href: alamat.csv(id), download: '' }, ikon('unduh'), 'Unduh CSV'), tombolUlang(r), tombolHapus(r)), t.ringkas, t.el, ...[r.note && h('p', { className: 'pudar kecil', textContent: 'Catatan: ' + r.note }), layarTerakhir(r)].filter(Boolean));
    }
    const jeda = r.status === 'diblokir' && (await api('saya')).diblokirSampai;
    if (signal.aborted) return;
    const pesan = {
      selesai: { judul: 'Tidak ada iklan yang ditemukan', isi: 'Coba kata kunci yang lebih umum. Kalau produk ini biasanya ramai iklan, Facebook mungkin sedang membatasi server kami. Ulangi nanti, atau pakai ekstensi di Chrome Anda.', aksi: [tombolUlang(r, true), keImpor()] },
      diblokir: { judul: 'Facebook membatasi server kami', isi: `Kuota Anda tidak terpakai. ${jeda ? `Riset baru bisa dimulai lagi pukul ${pukul(jeda)}. Kalau tidak mau menunggu, pakai ekstensi di Chrome Anda.` : 'Jedanya sudah lewat, jadi riset ini bisa dicoba lagi.'}`, aksi: jeda ? [keImpor(true)] : [tombolUlang(r, true), keImpor()], kecil: r.note },
      gagal: { judul: 'Riset ini berhenti di tengah jalan', isi: 'Kuota Anda tidak terpakai. Coba jalankan lagi.', aksi: [tombolUlang(r, true)], kecil: r.note },
      dibatalkan: { judul: 'Riset ini dibatalkan', isi: 'Tidak ada iklan yang disimpan.', aksi: [tombolUlang(r, true)] },
    }[r.status];
    isi.replaceChildren(...kepala(r, tombolHapus(r)), keadaan({ ...pesan, aksi: pesan.aksi.filter(Boolean) }), ...[layarTerakhir(r)].filter(Boolean));
  }

  async function muat() {
    let d;
    try { d = await api('riset/' + id); } catch (e) {
      if (signal.aborted) return;
      if (!layar || !e.putus) throw e;
      layar.putus(true); return nanti(signal, () => muat().catch(rusak), 5000);
    }
    if (signal.aborted) return;
    if (!HIDUP.includes(d.riset.status)) {
      if (layar && d.riset.status === 'selesai') kabar(`Riset selesai. ${angka(d.riset.found)} iklan terbaca.`);
      layar = null; return selesai(d);
    }
    if (!layar) { layar = berjalan(d.riset, signal, batalkan); isi.replaceChildren(...kepala(d.riset), layar.el); }
    layar.perbarui(d.riset);
    nanti(signal, () => muat().catch(rusak), 2500);
  }
  const rusak = (e) => { if (e.kode === 401) return segarkan(); isi.replaceChildren(h('a', { className: 'balik', ...tautan('/') }, ikon('kembali'), 'Semua riset'), e.kode === 404 ? keadaan({ judul: 'Riset ini tidak ditemukan', isi: 'Mungkin sudah dihapus, atau dibuat dengan akun lain.', aksi: [h('a', { className: 'tombol utama', ...tautan('/') }, 'Lihat semua riset')] })
      : keadaan({ judul: 'Halaman ini gagal dimuat', isi: e.message, aksi: [h('button', { className: 'tombol utama', textContent: 'Muat ulang', onclick: segarkan })] })); };

  kerangka(me, 'riset', 'Riset Radar', isi);
  await muat().catch((e) => { if (e.kode === 401) throw e; rusak(e); });
}
