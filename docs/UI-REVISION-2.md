# Revisi UI kedua

Catatan historis: galeri pada revisi ini diganti daftar tanpa preview sesuai koreksi pemilik. Lihat [revisi ketiga](UI-REVISION-3.md) untuk tampilan terbaru.

Pemilik menilai versi pertama terlalu mirip tampilan lama. Revisi ini mengubah komposisi workspace dan mengembalikan Geist, font aplikasi sebelum perubahan UI. Baseline revisi: `395c111`; branch `ui/scail-refresh`. Production belum di-deploy.

## Perubahan yang terlihat

- Sidebar permanen diganti topbar. Dialog Workspace memuat pilihan brand, administrasi sesuai role, dan tindakan akun. Pada HP, pemilih tema tersedia dalam dialog.
- Navigasi brand menjadi dock terpisah. Area kerja memakai lebar penuh, dengan judul halaman yang lebih jelas.
- Daftar LP menjadi galeri. Halaman yang punya versi tersimpan menampilkan preview asli dari endpoint internal yang sudah ada. Draft baru memiliki status belum dipublish, tanpa thumbnail palsu.
- Pencarian nama/slug, filter status, serta mode galeri/daftar bekerja di browser atas halaman yang memang sudah boleh dibaca pengguna. Urutan query halaman tidak berubah.
- Halaman pemilihan brand menonjolkan jumlah halaman dan versi live dari query asli. Analytics memberi prioritas visual pada jumlah pengunjung.
- Geist menggantikan Plus Jakarta Sans pada aplikasi dan panel editor. Font pilihan pengguna di LP tidak berubah.

## Verifikasi dan batasnya

Build produksi, lint source, dan 43 test yang sudah ada lulus. Matriks browser mencakup 170 kombinasi: 17 route, 5 lebar layar (320, 390, 768, 1024, 1440), dan dua tema. Pemeriksaan menunggu heading konten muncul setelah loading, kemudian memeriksa status, font Geist, tema, dan overflow dokumen. Form tambah brand yang sempat melebar pada 320 px diperbaiki dan diperiksa ulang. Tambahan 34 cek memverifikasi form tersebut, galeri/daftar dengan badge perubahan belum live, serta login. Semua hasil final lolos; tidak ada JavaScript page errors pada pengujian tersebut. Teks judul dan subdomain panjang juga diperiksa.

Interaksi yang diperiksa: pencarian, kombinasi filter, hasil kosong/reset, mode galeri/daftar pada lima lebar dan dua tema, dialog Workspace lewat dua pemicu, fokus keyboard/Escape, persistensi tema, tema sistem, navigasi admin, tab aktif pada HP, menu pengaturan halaman, dan link preview ke editor. Alur editor mencakup library, simpan draft, publish, serta perbandingan warna/font/teks LP antar tema aplikasi.

Dua akun brand terpisah diperiksa: navigasi hanya berisi brand yang boleh diakses, menu admin tidak muncul, dan request preview versi brand lain ditolak 404. Galeri tidak menghasilkan request tracker/pixel. Ini pemeriksaan regresi UI dan penggunaan preview; bukan pentest ulang seluruh aplikasi.

Tidak ada perubahan pada handler autentikasi/otorisasi, API, Server Actions, schema, query analytics, CSP/proxy, dependency, renderer/style/template LP, atau endpoint preview. Iframe baru memakai sandbox tanpa izin script; endpoint lama juga mengirim CSP `script-src 'none'`. Preview tidak memakai halaman publik sebagai sumber.

QA memakai database PostgreSQL terpisah pada 15438 dan aplikasi pada 14008. Tes API mutasi editor mengirim Origin localhost:4005 melalui Playwright `route.fetch`, mengikuti allowlist aplikasi yang sudah ada. Konfigurasi CSRF tidak diubah. Tidak ada pengujian edge production atau perangkat fisik; browser memakai Chrome headless dan viewport emulasi. Data screenshot seluruhnya fixture berlabel QA.

Lint source bersih. Tiga error lint lama di file test serta warning runtime yang dicatat pada laporan versi pertama tetap di luar perubahan ini.

## Delivery gate

Arahan dan alasan desain ada di [DESIGN.md](../DESIGN.md). Bukti browser, build, dan screenshot disimpan di `output/revision-2/`. Status berikut berlaku pada perubahan revisi ini, bukan klaim audit semua kontrol lama.

- R-01 PASS: palet netral/biru mengikuti logo; aksen analytics menandai metrik utama.
- R-02 PASS: tidak menambahkan em dash dekoratif pada copy produk.
- R-03 PASS: matriks responsive ditambah perbaikan grid form 320 px dan wrapping label panjang.
- R-04 PASS: ikon tab menjelaskan tujuan route; search/grid/list menunjukkan kontrol nyata.
- R-05 PASS: galeri LP, pemilih workspace, analytics, dan form mengikuti komposisi berbeda sesuai tugasnya.
- R-06 PASS: Geist dipulihkan sesuai pilihan eksplisit pemilik; font browser diperiksa.
- R-07 PASS: latar netral tanpa pola dekoratif.
- R-08 PASS: panah workspace menunjukkan navigasi; tidak dipasang pada semua tombol.
- R-09 PASS: badge hanya status Live/Draft, halaman utama, dan perubahan belum live.
- R-10 PASS: tidak menambahkan glassmorphism.
- R-11 PASS: panel, tombol, badge, dan avatar memakai radius sesuai fungsi.
- R-12 PASS: bayangan ringan pada dock/kartu; bayangan preview membedakan LP dari kontrol aplikasi.
- R-13 PASS: tidak menambahkan glow.
- R-14 PASS: kartu LP menampung preview dan tindakan halaman nyata, bukan fitur pemasaran.
- R-15 PASS: kontrol memakai tindakan spesifik: Halaman baru, Buka editor, Hapus pencarian & filter.
- R-16 PASS: copy memakai istilah pekerjaan halaman, tanpa klaim pemasaran generik.
- R-17 PASS: jumlah halaman dan analytics berasal dari query lama; tidak membuat statistik demo di produk.
- R-18 PASS: tidak menambahkan testimonial atau profil fiktif.
- R-19 PASS: perubahan state singkat; reduced motion yang sudah ada dipertahankan.
- R-20 PASS: pengenalan LP lewat preview asli menjadi fokus komposisi workspace.
- R-21 PASS: terang, gelap, dan sistem tersedia; mode HP lewat dialog Workspace.
- R-22 PASS: tidak menambahkan ilustrasi.
- R-23 PASS: logo asli tetap; preview adalah hasil renderer yang ada, bukan aset buatan.
- R-24 PASS: tujuan navigasi diuji; otorisasi route tetap di server.
- R-25 PASS: token warna tidak berubah; pasangan baru memakai kombinasi primary/primary-foreground, muted/muted-foreground, dan card/muted-foreground yang sudah lolos perhitungan pada revisi pertama.
- R-26 PASS: search, filter, reset, galeri/daftar, dua pemicu menu, dan link kartu mempunyai hasil yang diperiksa.
- R-27 PASS: hasil filter kosong memberi tindakan reset; draft ditandai belum dipublish; loading/error yang ada dipertahankan.
- R-28 PASS: tidak menambahkan FAQ.
- R-29 PASS: satu aksen biru dengan warna status semantik yang sudah ada.
- R-30 PASS: tidak menyalin situs referensi atau template produk lain.
- R-31 PASS: alasan perubahan struktur dan penggunaan preview tercatat di DESIGN.md.
- R-32 PASS: dialog diuji Tab/Escape/focus restore; preview noninteraktif tidak masuk tab order; link pembungkus memiliki nama dan fokus terlihat.
- R-33 PASS: source/CSS ditulis langsung melalui patch; skrip QA hanya memeriksa aplikasi dan fixture.
- R-34 PASS: dua tema diperiksa pada route yang sama; preferensi tema dan mode sistem diuji.
- R-35 PASS: build, test, matriks, dan interaksi dicatat; screenshot menunggu konten selesai dimuat.
- R-36 PASS: tidak mengklaim keamanan mutlak atau seluruh perangkat sudah diuji.
- R-37 PASS: revisi mengikuti koreksi pemilik; ENERGY 3 / RHYTHM 3 / MOTION 1 tercatat.
- R-38 PASS: data aplikasi memakai sumber nyata; data uji berlabel QA dan dipisahkan dari production.
- Liveliness/dials PASS: hierarki judul dan preview diperkuat, komposisi bervariasi, motion tetap singkat.
- Liveliness/focus PASS: halaman LP menonjolkan preview; analytics menonjolkan pengunjung; pemilih brand menonjolkan workspace.
- Liveliness/spacing PASS: navigasi atas membebaskan lebar kerja; dock memisahkan konteks brand dari konten.
- Liveliness/accent PASS: biru menandai tujuan aktif, aksi utama, dan metrik utama.
- Liveliness/identity PASS: logo asli, Geist, dock brand, dan preview halaman berulang konsisten.
- Liveliness/design read PASS: koreksi dan alasan implementasi tercatat sebelum perubahan.
- C-1 PASS: perubahan struktur dibuat untuk menjawab koreksi pemilik dan pengenalan halaman.
- C-2 PASS: kontrol baru memiliki aksi nyata dan catatan pengujian.
- C-3 PASS: tidak menambah feed, grafik, atau angka untuk mengisi ruang.
- C-4 PASS: viewport, tema, keyboard dialog, serta state filter diperiksa; batas emulasi dinyatakan.
- C-5 PASS: angka tidak difabrikasi; preview menampilkan versi tersimpan; draft tanpa versi tidak disamarkan sebagai preview live.

## Preview

- [Galeri terang](../output/revision-2/gallery-light.png)
- [Galeri gelap](../output/revision-2/gallery-dark.png)
- [Galeri di HP](../output/revision-2/gallery-mobile-dark.png)
- [Mode daftar](../output/revision-2/list-light.png)
- [Pemilih brand](../output/revision-2/workspaces-light.png)
- [Analytics](../output/revision-2/analytics-light.png)
- [Editor dengan Geist](../output/revision-2/editor-dark.png)

Screenshot galeri final memakai filter Live; data berasal dari tiga halaman QA yang sudah memiliki versi tersimpan. State draft dan hasil filter kosong diuji terpisah. Ketiga akun QA, database, credential, dan session browser sementara dibersihkan setelah verifikasi.
