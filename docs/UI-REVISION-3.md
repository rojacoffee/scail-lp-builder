# Daftar halaman tanpa preview

Koreksi pemilik: shell baru sudah lebih segar, tetapi preview menghabiskan tempat. Revisi dari `6788ab8` mengganti galeri dengan satu panel daftar, pemisah antarbaris, judul/status berdekatan, metrik sejajar, dan tombol Edit/menu. Pada HP, metrik dan aksi berada di bawah identitas halaman. Geist, logo, navigasi, dan tema tetap.

Preview iframe, placeholder draft, tombol galeri/daftar, serta CSS pendukungnya dihapus. Search, filter status, jumlah hasil, status halaman utama/perubahan belum live, URL, tanggal, lifetime visitors/page views, dan tindakan halaman dipertahankan. Query, kalkulasi, permission, API, Server Actions, serta LP pengunjung tidak berubah.

## Bukti verifikasi

- Build produksi dan TypeScript lulus: `output/revision-3/build-retry.log`. Build pertama berhenti dengan status 143 setelah compile, tanpa diagnostik error kode; retry selesai dengan status 0.
- `npx eslint src` dan `git diff --check` bersih.
- Chrome/Playwright: 10 kombinasi daftar (320, 390, 768, 1024, 1440 px × terang/gelap), ditambah 5 ukuran untuk judul 120 karakter. Tidak ada overflow dokumen/baris pada matriks utama; judul panjang tidak menyebabkan overflow dokumen. Geist terdeteksi pada seluruh matriks utama.
- Pencarian nama tanpa membedakan huruf besar/kecil, pencarian slug, kombinasi filter tanpa hasil, reset, dan tiga status bekerja.
- Badge halaman utama/perubahan belum live tampil. Angka fixture 1.234 pengunjung dan 5.678 page view ditampilkan sesuai data QA.
- Menu membuka Pengaturan; Escape menutup dialog. Simpan nama 120 karakter berhasil. Link Analytics membuka halaman yang sesuai; Edit membuka editor dengan tombol Publish. Brand kosong menampilkan CTA halaman pertama.
- Tab dari search menuju filter lalu judul halaman. Fokus memakai outline global yang sudah ada. Notifikasi simpan diuji pada 390 px: x=16, lebar=358, seluruhnya berada dalam viewport.
- Tidak ada request `/preview/`, iframe pada daftar, atau JavaScript page errors dalam pengujian. Hasil: `checks.json`, `browser.log`, `toast.log`.
- Delapan pasangan teks sekunder/latar normal dan hover memenuhi kontras AA: `contrast.json`.

QA memakai akun sintetis, database terpisah `scail_ui_v3` pada 15439, aplikasi pada 14009. Screenshot berlabel QA; angka bukan data pelanggan. Pengujian ini regresi UI dalam browser emulasi, bukan pentest ulang atau pemeriksaan perangkat fisik. Test suite backend tidak diulang karena tidak ada perubahan logic. Production belum di-deploy. Pembersihan dicatat di `output/revision-3/cleanup.json`.

## Delivery gate

Gate berlaku pada revisi daftar ini. Bukti shell/editor yang tidak berubah tetap ada di laporan revisi kedua.

- R-01 PASS: token netral/biru lama dipakai; tidak menambah gradient.
- R-02 PASS: copy perubahan tidak menambah em dash.
- R-03 PASS: matriks 15 kondisi dan screenshot HP menunjukkan wrapping tanpa overflow.
- R-04 PASS: ikon search, rumah, external link, dan menu tetap menjelaskan fungsi; ikon galeri dihapus.
- R-05 PASS: daftar dipilih untuk tugas memindai halaman sesuai koreksi pemilik.
- R-06 PASS: font Geist tetap, diverifikasi browser.
- R-07 PASS: latar solid lama tetap, tanpa pola dekoratif.
- R-08 PASS: ikon external link hanya untuk URL publik.
- R-09 PASS: badge hanya status, halaman utama, dan perubahan belum live.
- R-10 PASS: tidak menambah glassmorphism.
- R-11 PASS: panel radius 16 px, baris datar, kontrol memakai radius lama.
- R-12 PASS: satu bayangan panel; tiap baris tanpa bayangan.
- R-13 PASS: tidak menambah glow.
- R-14 PASS: satu daftar halaman nyata menggantikan kartu preview.
- R-15 PASS: label Edit, filter status, dan reset menjelaskan tindakan.
- R-16 PASS: copy faktual pekerjaan halaman, tanpa klaim pemasaran.
- R-17 PASS: query lifetime metrics tetap; fixture nonnol ditampilkan tepat.
- R-18 PASS: tidak menambah testimonial atau profil fiktif pada produk.
- R-19 PASS: hanya hover 120 ms; aturan reduced motion lama tetap.
- R-20 PASS: identitas Scail dan dock baru tetap; daftar mengikuti kebutuhan pemilik.
- R-21 PASS: terang/gelap tersedia dan diuji; pemilih sistem tidak berubah.
- R-22 PASS: tidak menambah ilustrasi.
- R-23 PASS: logo asli tetap; preview dihapus tanpa aset pengganti.
- R-24 PASS: link editor/analytics diklik ke halaman yang sesuai; route lain tidak berubah.
- R-25 PASS: `contrast.json` memuat rasio delapan pasangan warna teks sekunder, seluruhnya ≥4,5.
- R-26 PASS: hasil search, filter, reset, menu, save, Edit, dan Analytics tercatat di `checks.json`.
- R-27 PASS: brand kosong dan hasil pencarian kosong diuji; loading/error route tetap.
- R-28 PASS: tidak menambah FAQ.
- R-29 PASS: palet semantik sebelumnya tetap.
- R-30 PASS: tidak menyalin situs referensi.
- R-31 PASS: tujuan daftar, spacing, dan elevation tercatat dalam DESIGN.md.
- R-32 PASS: urutan Tab dan Escape diuji; outline global tetap; Edit/Analytics punya nama halaman dalam accessible label.
- R-33 PASS: perubahan source/CSS melalui patch langsung; skrip QA hanya menguji fixture.
- R-34 PASS: kedua tema lolos lima viewport; font tetap Geist.
- R-35 PASS: build, lint, matriks, interaksi, dan screenshot diperiksa; bukti tersimpan.
- R-36 PASS: laporan membatasi klaim pada regresi UI yang diperiksa.
- R-37 PASS: mengikuti koreksi eksplisit pemilik; ENERGY 3 / RHYTHM 3 / MOTION 1 tetap.
- R-38 PASS: data QA ditandai dan terpisah; produk tetap memakai data server.
- Liveliness/dials PASS: hierarki shell baru tetap; daftar dibuat padat sesuai arah pemilik.
- Liveliness/focus PASS: judul/status halaman menjadi fokus; preview tidak lagi bersaing dengan aksi.
- Liveliness/spacing PASS: satu panel daftar menggantikan grid; metrik berpindah ke bawah pada HP.
- Liveliness/accent PASS: biru tetap menandai aksi utama dan navigasi aktif.
- Liveliness/identity PASS: logo asli, Geist, dan dock brand tetap.
- Liveliness/design read PASS: koreksi pemilik dan alasan tercatat di DESIGN.md.
- C-1 PASS: alasan perubahan ialah mengurangi tempat yang dipakai preview.
- C-2 PASS: tidak menambah kontrol kosong; toggle galeri dihapus.
- C-3 PASS: setiap baris berasal dari halaman yang tersedia bagi akun.
- C-4 PASS: layar kecil, tema, judul panjang, state kosong, dan keyboard diuji.
- C-5 PASS: metrik fixture sesuai query; batas hasil pengujian dinyatakan.

## Tampilan

- [Desktop terang](../output/revision-3/list-light-1440.png)
- [Desktop gelap](../output/revision-3/list-dark-1440.png)
- [HP terang](../output/revision-3/list-light-390.png)
- [HP gelap](../output/revision-3/list-dark-390.png)
- [Judul panjang di HP](../output/revision-3/long-title-mobile.png)
