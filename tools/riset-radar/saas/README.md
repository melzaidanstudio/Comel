# Riset Radar SaaS

Web Node.js (Fastify), PostgreSQL, dan worker Playwright. Tiap sesi riset membuka satu browser headless sendiri, menggulir Ad Library Indonesia, membaca kartu, lalu ditutup. Pembaca dan logikanya sama dengan ekstensi (`../core.js`, `../reader.js`).

## Pasang di VPS

A record domain harus sudah mengarah ke VPS. Sebagai root:

```bash
DOMAIN=radar.domainanda.com bash tools/riset-radar/saas/deploy.sh
```

Jalankan perintah yang sama untuk memperbarui. Proyek Docker bernama `riset-radar`, terpisah dari aplikasi lain.

Database lama diperbarui otomatis saat web dan worker mulai; riset yang sudah ada tetap terbuka, hanya tanpa sampul.

## Tampilan

- `public/js/`: modul biasa tanpa build. `beranda.js` (pencarian, daftar, impor), `berjalan.js` (radar dan layar browser), `hasil.js` (kandidat, video sama, semua iklan), `masuk.js`. Semua permintaan ke server lewat `api.js`.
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

## Kalau Facebook membatasi server

- Tidak ada login, proxy bergilir, penyamaran, atau pemecah captcha. Kalau ditolak, sesi ditandai dibatasi, kuota tidak terpakai, dan worker berhenti 60 menit (`COOLDOWN_MIN`).
- Facebook juga bisa membatasi dengan menjawab "No ads match". Tiga sesi kosong berturut-turut diperlakukan sebagai pembatasan.
- Jalan cadangan: pakai ekstensi di Chrome sendiri, unduh CSV, lalu impor. Ini tidak memakai browser server.
- Ketentuan Meta melarang pengumpulan data otomatis tanpa izin. Pemilik layanan menanggung risiko itu.

## Tes

```bash
npm ci
TEST_DATABASE_URL=postgres://radar@localhost:5432/radar_test npm test
```
