# Verifikasi rombakan UI Scail

Tanggal: 18 Oktober 2026. Baseline: `2161a51`. Branch review: `ui/scail-refresh`.

Laporan ini merekam versi pertama, commit `395c111`. Pemilik meminta perubahan komposisi yang lebih besar dan pengembalian font Geist setelah meninjau versi tersebut. Lihat [verifikasi revisi kedua](UI-REVISION-2.md) untuk hasil terbaru.

## Cakupan

UI aplikasi: login, navigasi workspace, halaman brand, analytics, lead, pengaturan, administrasi, serta panel editor dan library gambar. Logo memakai dua aset Scail asli dari VPS. Tema terang, gelap, dan sistem; pilihan tersimpan di browser. Arahan dan alasan desain ada di [DESIGN.md](../DESIGN.md).

Perubahan dibuat di worktree terpisah. Production belum di-deploy. Data screenshot adalah fixture QA, bukan data pelanggan.

Tidak ada perubahan pada `src/lib`, Server Actions, API handlers, proxy, Prisma/schema/migrasi, dependency, konfigurasi Next, runtime tracker, maupun renderer/style/template LP publik. Root layout hanya membaca nonce CSP yang sudah tersedia untuk initializer tema. Kebijakan CSP tidak diubah. Tampilan LP dalam iframe editor dibandingkan melalui teks dan computed styles sebelum/sesudah pergantian tema: sama.

## Hasil pemeriksaan

- PASS: production build `npm run build -- --webpack`, termasuk TypeScript.
- PASS: 43 test yang sudah ada, 9 file test.
- PASS: `npx eslint src`, tanpa error/warning; `git diff --check` bersih.
- PASS: 182 kombinasi route, ukuran layar, dan tema. 140 pemeriksaan utama mencakup 14 route × 5 lebar (320, 390, 768, 1024, 1440) × 2 tema. Tambahan 42 pemeriksaan mencakup detail halaman, detail brand, analytics halaman, heatmap, optimizer, detail eksperimen, dan login. Tidak ada horizontal overflow pada dokumen atau respons route gagal dalam matriks final.
- PASS: 28 pasangan warna token; teks minimal 4.5:1, batas input dan indikator fokus minimal 3:1. Rincian rasio tersedia di `output/verification/contrast.json`.
- PASS: matriks utama dan interaksi editor tidak mencatat JavaScript page errors.
- PASS: initializer tema membawa nonce yang sama dengan CSP response. Pemindaian bundle browser tidak menemukan nilai dummy `DATABASE_URL` atau `SECRET_KEY` yang dipakai QA.
- PASS: hash dua file logo sama dengan aset asli yang dipilih dari VPS.

`npm run lint` seluruh repository masih melaporkan 3 error `no-explicit-any` di `tests/ai-apply.test.ts` dan 13 warning variabel tidak dipakai di `public/lpb/runtime.js`. Keduanya sudah ada pada baseline dan tidak diubah dalam pekerjaan UI.

## Catatan interaksi yang benar-benar dijalankan

- Tema terang/gelap mengubah permukaan aplikasi; pilihan bertahan setelah reload. Mode sistem mengikuti perubahan preferensi browser.
- Menu seluler membuka dialog, menahan fokus selama 16 kali Tab, menutup lewat Escape, dan mengembalikan fokus ke tombol Menu. Link Tim Scail menavigasi ke halaman yang sesuai.
- Tab Pengaturan aktif tetap terlihat setelah navigasi pada layar 390 px.
- Editor: edit judul, simpan draft, dan publish menghasilkan respons sukses melalui handler asli.
- Library gambar membuka modal, menahan fokus selama 10 kali Tab, menutup lewat Escape, dan mengembalikan fokus ke pemicu.
- Menu halaman membuka Pengaturan; perubahan nama tersimpan dan tampil pada daftar.
- Wizard Halaman kosong membuat halaman dan membuka editor.
- Menu halaman memindahkan fixture ke Sampah; Pulihkan mengembalikannya.
- Pilih lead, ubah status massal, dan unduh CSV berjalan pada fixture QA.
- Preset analytics 30 hari memperbarui parameter tanggal; grafik dapat diganti menjadi tabel lalu kembali.
- Route heatmap dan optimizer dapat dibuka. Pemanggilan layanan AI eksternal tidak dijalankan.
- Keluar mengarahkan kembali ke login. Form login kosong memicu validasi; password salah menampilkan pesan generik.
- Dua akun brand terpisah hanya mendapat navigasi yang sesuai. Membuka brand lain menampilkan 404 tanpa isi halaman brand; admin navigation tidak muncul. Next dapat mengirim HTTP 200 untuk UI 404 yang sudah mulai di-stream, sehingga penolakan diperiksa pada hasil render juga.
- Akun wajib ganti password diarahkan ke halaman password tanpa menu workspace.
- Kegagalan query halaman diuji pada database QA: error view tampil; setelah query dipulihkan, Coba lagi memuat ulang halaman. Error di layout/auth sendiri tetap ditangani boundary bawaan Next.

## Batas verifikasi

Browser yang dipakai adalah Chromium/Chrome headless dengan viewport desktop dan mobile. Ini bukan sertifikasi aksesibilitas lengkap atau pengujian semua perangkat fisik. Matriks memeriksa status, tema, dan overflow, disertai inspeksi screenshot representatif; tidak mengklaim setiap piksel atau seluruh state fitur lama sudah diperiksa.

Database PostgreSQL QA berjalan terpisah pada port 15437; aplikasi QA pada 14007. Karena API mutasi mempunyai allowlist Origin port 4005, tes editor mengirim ulang request melalui Playwright `route.fetch` dengan Origin localhost:4005. Kebijakan CSRF aplikasi tetap utuh. Karena itu, tes ini membuktikan interaksi UI dan handler pada lingkungan QA, bukan konfigurasi edge production.

Probe host LP melalui server QA menemukan rewrite localhost yang berakhir 404; tidak dijadikan bukti keberhasilan routing domain publik dan tidak diperbaiki dalam cakupan UI. Perlindungan cakupan LP dibuktikan lewat diff renderer yang kosong dan perbandingan iframe editor. Routing domain, Cloudflare, email, CAPI, integrasi AI, dan pentest menyeluruh tidak diuji ulang dalam pekerjaan ini.

## Delivery gate antislop

Status berikut berlaku pada perubahan UI ini. Fitur lama yang tidak diubah tidak diklaim telah diuji lengkap.

- R-02 PASS: copy baru tidak memakai em dash dekoratif.
- R-03 PASS: 182 pemeriksaan responsive final tanpa overflow dokumen; kontrol optimizer membungkus dan grid eksperimen menggunakan kolom `minmax(0, 1fr)`.
- R-17 PASS: statistik tetap berasal dari query yang sama; tidak ada metrik pemasaran baru.
- R-18 PASS: tidak menambahkan testimonial atau profil fiktif dalam produk.
- R-23 PASS: logo asli sesuai permintaan; tidak membuat aset gambar baru. Fixture QA diberi label data uji.
- R-24 PASS: navigasi mempertahankan route nyata dan akses server; tujuan utama tercakup matriks browser.
- R-25 PASS: 28 pasangan token lolos perhitungan rasio, termasuk input dan fokus. Tidak mencakup warna pilihan pengguna pada LP.
- R-26 PASS: kontrol baru tema, menu, dan pemulihan error memiliki hasil teramati; interaksi yang diubah dicatat di atas. Tidak menambahkan tombol placeholder.
- R-27 PASS: loading menyebut workspace; error memberi tindakan muat ulang; empty state lama tetap tersedia dan terlihat pada fixture tanpa data.
- R-28 PASS: tidak menambahkan FAQ.
- R-32 PASS: fokus terlihat melalui token ring, skip link tersedia, dialog menu/library diuji Tab dan Escape beserta pengembalian fokus.
- R-33 PASS: perubahan source ditulis langsung melalui patch; skrip QA tidak menghasilkan atau menimpa CSS aplikasi.
- R-34 PASS: dua tema diuji pada matriks yang sama; preferensi tersimpan dan mode sistem mengikuti browser.
- R-35 PASS: build, test, browser matrix, dan catatan click-through tersedia. Batas pengujian dinyatakan terpisah.
- R-36 PASS: tidak menambahkan klaim aman mutlak, compliance, atau performa.
- R-37 PASS: brief pengguna dan Design Read tercatat sebelum implementasi.
- R-38 PASS: data produk tetap memakai sumber lama; screenshot memakai fixture berlabel QA.
- R-01 PASS: biru mengikuti logo; netral membedakan permukaan, tanpa gradient dekoratif.
- R-04 PASS: ikon lama dipertahankan untuk kontinuitas; ikon baru matahari/bulan/monitor/menu menjelaskan aksi.
- R-06 PASS: alasan Plus Jakarta Sans tercatat; font aplikasi dilayani lokal oleh Next. Puck menggunakan CSS resmi tanpa import font eksternal.
- R-07 PASS: latar netral tanpa pola grid atau dot dekoratif.
- R-08 PASS: tidak menambahkan panah dekoratif pada seluruh tombol; panah kembali dan external link tetap fungsional.
- R-09 PASS: badge menunjukkan status halaman/eksperimen yang nyata.
- R-10 PASS: tidak menambahkan glassmorphism.
- R-12 PASS: elevasi dipakai untuk sidebar, login, overlay; data rows tetap datar. Tujuannya tercatat dalam DESIGN.md.
- R-13 PASS: tidak menambahkan glow.
- R-14 PASS: daftar halaman memakai baris; brand memakai kartu navigasi; tidak menambahkan kartu fitur pemasaran.
- R-19 PASS: motion baru hanya feedback singkat; reduced motion tersedia. Spinner lama/loading hanya menandai pekerjaan yang berlangsung.
- R-22 PASS: tidak menambahkan ilustrasi.
- Liveliness/dials PASS: ENERGY 2 / RHYTHM 2 / MOTION 1 tercatat dan sesuai tampilan.
- Liveliness/focal point PASS: aksi halaman, form login, atau canvas editor menjadi fokus sesuai tugas layar.
- Liveliness/spacing PASS: sidebar memisahkan navigasi global; header dan tabs mengelompokkan konteks brand; baris data tetap rapat.
- Liveliness/accent PASS: biru muncul pada aksi utama dan navigasi aktif.
- Liveliness/identity PASS: logo asli, tipografi Jakarta, sidebar terangkat, dan susunan header brand berulang konsisten.
- Liveliness/design read PASS: brief, alasan palet, font, layout, elevasi, dan motion tersedia dalam DESIGN.md.
- C-1 PASS: keputusan visual utama memiliki alasan tertulis.
- C-2 PASS: kontrol baru diuji; tidak ada kontrol baru tanpa aksi.
- C-3 PASS: login, daftar halaman, analytics, form, dan editor mempertahankan kebutuhan konten masing-masing.
- C-4 PASS: matriks tema/viewport, keyboard dialog, serta pemulihan error dijalankan; keterbatasan perangkat dinyatakan.
- C-5 PASS: angka tetap dari aplikasi, fixture diberi label, hasil tes tidak dipresentasikan sebagai jaminan keamanan.
- R-05 PASS: komposisi bervariasi mengikuti jenis pekerjaan, bukan susunan kartu seragam.
- R-11 PASS: radius berbeda untuk tombol, panel, badge status, dan avatar.
- R-15 PASS: aksi spesifik seperti Halaman baru, Simpan draft, Publish, dan Coba lagi.
- R-16 PASS: copy baru memakai istilah tugas aplikasi; tanpa klaim pemasaran generik.
- R-20 PASS: identitas dan struktur berpusat pada pekerjaan brand/LP; tidak menyalin dashboard produk lain.
- R-21 PASS: terang/gelap/sistem tersedia sesuai permintaan pengguna.
- R-29 PASS: netral dan biru menjadi palet utama; warna success/warning/destructive digunakan sebagai status semantik.
- R-30 PASS: tidak memakai situs lain sebagai template salinan.
- R-31 PASS: alasan keputusan utama tercatat di DESIGN.md dan perubahan dapat ditinjau melalui diff.

## Bukti visual

- [Dashboard terang](../output/playwright/_app_b_qa-studio-light-1440.png)
- [Dashboard gelap](../output/playwright/_app_b_qa-studio-dark-1440.png)
- [Dashboard seluler](../output/playwright/_app_b_qa-studio-dark-390.png)
- [Login 320 px](../output/playwright/login-light-320.png)
- [Editor gelap](../output/playwright/editor-dark.png)
- [Library gelap](../output/playwright/library-dark.png)
- [Error dan pemulihan](../output/playwright/error-recovery-mobile.png)

JSON hasil dan log build/test yang tidak berisi credential disimpan di `output/verification/`. Credential, session browser, akun, dan database QA sementara dibersihkan setelah pengujian.
