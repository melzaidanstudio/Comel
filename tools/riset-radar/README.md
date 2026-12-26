# Riset Radar (ekstensi Chrome)

Membaca kartu iklan yang Anda buka di Facebook Ad Library, lalu menampilkan:

1. **Siapa yang membayar iklannya.** Boost Shopee: Shopee mengiklankan konten milik fanpage lain. Mandiri: fanpage memasang sendiri dengan link affiliate (`s.shopee.co.id`). Toko: link langsung ke `shopee.co.id`, biasanya toko atau brand. Iklan Shopee: promosi Shopee sendiri. Daftar kandidat hanya memuat Boost Shopee dan Mandiri.
2. **Video yang sama di banyak fanpage.** Dicocokkan dari nama file video atau kemiripan thumbnail (dHash, selisih maksimal 5 dari 64 bit) dan durasi (selisih maksimal 1 detik).
3. **Lama iklan berjalan**, dihitung dari tanggal mulai di kartu.

## Pasang

1. Ekstrak ZIP, buka `chrome://extensions`, nyalakan **Developer mode**.
2. Klik **Load unpacked**, pilih folder `riset-radar`.
3. Buka Ad Library (negara Indonesia, semua iklan), cari kata kunci, lalu gulir seperti biasa. Panel ada di kanan bawah.

## Skor kandidat

Aktif 14+ hari: 2 poin (30+ hari: 3). Video di 3+ fanpage: 2 (5+: 3). 3+ variasi: 1. Di-boost Shopee: 1. Masuk daftar mulai 2 poin.

## Batasan

- Hanya membaca kartu yang sudah tampil; tidak menggulir otomatis dan tidak mengunduh video. Data disimpan di Chrome Anda saja (maksimal 3.000 iklan).
- Jumlah fanpage hanya dihitung dari iklan yang sudah dimuat.
- Video yang sama dengan sampul berbeda bisa terlewat; video berbeda dengan sampul sangat mirip bisa tergabung.
- Lama tayang dan jumlah fanpage adalah petunjuk, bukan bukti penjualan.
- Bila Facebook mengubah tampilan kartu, pembaca di `reader.js` perlu disesuaikan.

## Versi server (SaaS)

Lihat `saas/`: web Node.js, PostgreSQL, dan worker Playwright yang membuka browser headless untuk tiap sesi riset. ZIP ekstensi bisa diunduh dari berandanya, dan CSV dari tombol **Unduh CSV** bisa diimpor ke sana.

## Tes

```bash
node --test tools/riset-radar/test/core.test.cjs
node tools/riset-radar/test/e2e.cjs   # halaman tiruan, butuh Playwright + ffmpeg + openssl
```
