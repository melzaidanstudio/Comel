# Riset Radar SaaS

Web Node.js (Fastify), PostgreSQL, dan worker yang mengambil iklan Ad Library Indonesia lewat API Apify. Tidak ada browser di server. Penggolongan dan skornya sama dengan ekstensi (`../core.js`).

## Pasang di VPS

Siapkan token dari https://console.apify.com/settings/integrations, dan arahkan A record domain ke VPS. Sebagai root:

```bash
DOMAIN=radar.domainanda.com bash tools/riset-radar/saas/deploy.sh
```

Skrip menanyakan token sekali dan menyimpannya di `.env` (tidak ikut ke git). Jalankan perintah yang sama untuk memperbarui. Proyek Docker bernama `riset-radar`, terpisah dari aplikasi lain.

Database lama diperbarui otomatis saat web dan worker mulai; riset yang sudah ada tetap terbuka.

## Tampilan

- `public/js/`: modul biasa tanpa build. `beranda.js` (pencarian, daftar, impor), `berjalan.js` (radar dan iklan yang baru masuk), `hasil.js` (kandidat, video sama, semua iklan), `masuk.js`. Semua permintaan ke server lewat `api.js`.
- `public/app.css`: warna ada di `:root`. `--krem` latar, `--or2` oranye merek, `--or3` batang data, `--or4` tautan, `--tinta` teks. Pasangan warnanya lolos kontras WCAG AA; hitung ulang kalau diganti.
- Font Plus Jakarta Sans dilayani sendiri (lisensi OFL di `public/fonts/`). CSP melarang gaya dan skrip inline.
- Sampul iklan dikecilkan ke JPEG sekitar 10 KB dan disimpan di kolom `ads.cover`, karena alamat gambar Facebook kedaluwarsa.
- ZIP ekstensi (`/ekstensi/riset-radar.zip`) dirakit saat web mulai dari berkas di folder atas.

## Mengelola pelanggan

```bash
cd tools/riset-radar/saas
docker compose exec web node src/admin.mjs daftar
docker compose exec web node src/admin.mjs paket email@pelanggan.com pro
docker compose exec web node src/admin.mjs sandi email@pelanggan.com
```

Batas paket ada di `src/auth.mjs` (`PLANS`). Belum ada pembayaran, verifikasi email, dan reset sandi mandiri.

## Apify

```bash
docker compose exec worker node src/admin.mjs apify                  # cek token dan sisa pemakaian, gratis
docker compose exec worker node src/admin.mjs coba "rak dapur"       # ambil 10 iklan, paling mahal sekitar US$0,06
docker compose exec worker node src/admin.mjs coba "rak dapur" shopee
```

- Actor bawaan `apify/facebook-ads-scraper` ditagih per iklan: US$5,80 per 1.000 di paket Free, US$5,00 di Starter (Desember 2026). Cek tarif terbaru di halaman actor.
- Tiap riset dikirim dengan `resultsLimit` dan `maxTotalChargeUsd`, jadi biayanya tidak bisa melewati jumlah iklan yang diminta.
- `MAX_ADS_PER_DAY` di `.env` (bawaan 1000, sekitar US$5) membatasi seluruh server per hari WIB, di atas kuota tiap paket. Setelah diubah, jalankan `docker compose up -d`. Pasang juga batas bulanan di Apify: Settings → Billing → Limits.
- Token salah atau saldo habis: riset ditandai tidak tersedia, kuota pengguna tidak terpakai, dan antrean berhenti 10 menit (`COOLDOWN_MIN`).
- Pemetaan data ada di `toAd()` dalam `src/apify.mjs`. Actor lain butuh pemetaan sendiri.
- Label Boost Shopee dibaca dari halaman pembayar, halaman yang tampil, dan `brandedContent`. Apify tidak mendokumentasikan isi `brandedContent`, jadi cocokkan hasil `coba` dengan Ad Library.
- Jalan cadangan tanpa biaya: pakai ekstensi di Chrome sendiri, unduh CSV, lalu impor.
- Apify tetap mengumpulkan data dengan scraping. Ketentuan Meta melarang pengumpulan otomatis tanpa izin, dan pemilik layanan menanggung risiko itu.

## Tes

```bash
npm ci && npx playwright install chromium
TEST_DATABASE_URL=postgres://radar@localhost:5432/radar_test npm test
```

Tes memakai API Apify tiruan, jadi tidak butuh token. Playwright hanya untuk menguji antarmuka.
