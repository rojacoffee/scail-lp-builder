# Scail LP Builder — Product Requirements Document

| | |
|---|---|
| Versi | 1.3 |
| Tanggal | 15 Oktober 2026 |
| Status | Design phase, belum ada kode |
| Pemilik | Scail (scail.id) |
| Repo | `rojacoffee/scail-lp-builder` (private) |
| Pilot | Niera Studio, Rijau Snack |

---

## 1. Overview

### 1.1 Ringkasan

Scail LP Builder adalah aplikasi web untuk membuat, menerbitkan, dan mengukur landing page iklan milik brand-brand yang ditangani Scail. Aplikasi ini berdiri sendiri: repo, database, dan login terpisah dari website dan ERP Scail. Scail hanya pemakai dan pengelolanya.

Editor dibangun di atas [Puck](https://github.com/puckeditor/puck) (MIT, v0.23). Halaman disusun dari block (banner, tombol, grid produk, form), lalu dipublish ke `brand.scail.id` atau ke domain milik brand sendiri.

Setiap tombol bisa diberi event Meta Pixel / TikTok Pixel sendiri, dan setiap klik serta scroll tercatat di analytics internal. Lead dari form masuk ke inbox per brand.

### 1.2 Pengguna

| Peran | Siapa | Akses |
|---|---|---|
| Super Admin | Pemilik Scail | Semua brand, buat brand, buat akun, atur domain, lihat semua data |
| Scail Operator | Tim Scail (ads, desain) | Brand yang di-assign, edit dan publish semua halaman |
| Brand Account | Client (satu akun per brand) | Brand miliknya saja: edit, publish, lead, analytics, tracking |

Tidak ada pendaftaran mandiri. Semua akun dibuat oleh Super Admin, dengan username dan password awal yang diberikan Scail. Setiap brand hanya mendapat **satu akun** untuk mengakses workspace-nya. Brand tidak bisa membuat akun tambahan.

### 1.3 Tujuan

1. Brand Scail tidak lagi bergantung pada LP builder pihak ketiga (saat ini Niera, Oelek, dan Trueve memakai `merchant.id`).
2. Satu LP iklan siap publish dalam waktu kurang dari 30 menit dari template.
3. Event per tombol bisa diatur tanpa menyentuh kode, dan bisa diverifikasi sebelum iklan jalan.
4. Scail dan brand bisa melihat tombol mana yang diklik, sampai mana pengunjung scroll, dan section mana yang membuat mereka pergi.

### 1.4 Bukan tujuan (v1)

- Tidak dijual sebagai SaaS. Tidak ada billing, trial, kuota, atau paket.
- Tidak menjadi website builder umum (multi-halaman dengan navigasi, blog, toko online).
- Tidak memproses pembayaran atau checkout. Pembelian diarahkan ke Shopee, Tokopedia, TikTok Shop, atau WhatsApp.
- Tidak ada editor bebas posisi ala Canva. Pengguna menyusun block, bukan menggeser elemen per pixel.

### 1.5 Ukuran keberhasilan

| Metrik | Target |
|---|---|
| LP pilot live | Niera (bio + order) dan Rijau (sales page) live di builder ini, pindah dari `merchant.id` |
| Kecepatan halaman | LCP < 2,5 detik di 4G (Lighthouse mobile), skor Performance ≥ 85 |
| Akurasi event | Event di Meta Events Manager cocok ±5% dengan klik tercatat di analytics internal |
| Waktu bikin LP | < 30 menit dari template sampai publish |
| Ketersediaan | Halaman publik tetap bisa dibuka walau dashboard down (disajikan dari cache Cloudflare) |

---

## 2. Problem Statement

1. **LP tersebar di tool pihak ketiga.** Brand Scail memakai `merchant.id`, `hollaa.ai`, atau buatan sendiri. Scail tidak memegang data, tidak bisa menambah fitur, dan harus menyesuaikan diri dengan batasan tiap tool.
2. **Tracking tidak seragam.** Ada halaman yang memasang Pixel, GA4, TikTok, dan Clarity sekaligus (Trueve), ada yang hanya Pixel. Event per tombol ditentukan per tool dan sulit diaudit sebelum iklan jalan.
3. **Tidak ada data perilaku di satu tempat.** Untuk tahu tombol mana yang diklik atau banner mana yang membuat orang berhenti scroll, tim harus membuka beberapa dashboard (Meta, GA4, Clarity), dan sebagian brand tidak punya datanya sama sekali.
4. **Pekerjaan manual berulang.** Gambar dikompres manual sebelum upload (terlihat dari nama file `wecompress.com` di LP Trueve), link marketplace dirapikan manual agar terbuka di app, dan UTM tidak diteruskan ke link tombol.
5. **Tool komersial yang ada tidak pas.** Taroo (Rp39rb–899rb/bulan) dibangun untuk LP berbasis section teks dan lead form. LP brand Scail mayoritas berbasis gambar banner plus tombol ke marketplace, dan Scail butuh kendali penuh atas data dan event.

### Temuan dari LP referensi

Delapan LP referensi (Niera, B Erl, Oelek/Kraux, Trueve) dibedah di viewport mobile 390px. Polanya:

| Tipe | Contoh | Struktur |
|---|---|---|
| Bio IG | nierastudio.id, trueve/bio-ig, web.oelek.id | Cover → tumpukan tombol (Shopee, Tokopedia, TikTok, WA, website) → kadang banner produk + "Cek Shopee" |
| Katalog produk | nierastudio.id/order-niera, lp.berlcosmetics.com | Hero → grid 2 kolom (foto, nama, harga, tombol) → banner penutup → CTA besar |
| Sales page promo | kraux/order-oelek, trueve/sunday-nap | Banner → CTA → banner paket → CTA → … → best seller, garansi, testimoni (semua gambar) |

Kesimpulan untuk produk: teks utama ada di dalam gambar. Block yang paling penting adalah gambar, tombol, dan grid produk, bukan section teks.

---

## 3. Requirements

### 3.1 Functional requirements

| ID | Requirement | Fase |
|---|---|---|
| FR-01 | Super Admin bisa membuat brand, satu akun per brand, akun Scail Operator, dan meng-assign Operator ke brand | 1 |
| FR-02 | Pengguna login dengan username dan password, bisa ganti password sendiri | 1 |
| FR-03 | Pengguna hanya melihat brand tempat ia menjadi anggota (kecuali Super Admin) | 1 |
| FR-04 | Membuat halaman dari template atau dari kosong | 1 |
| FR-05 | Editor visual (Puck): tambah, urutkan, duplikat, hapus block, edit properti, preview mobile/desktop | 1 |
| FR-06 | Upload gambar ke R2 dengan kompres otomatis ke WebP dan ukuran responsif | 1 |
| FR-07 | Simpan draft otomatis, publish membuat snapshot versi yang tidak bisa diubah | 1 |
| FR-08 | Halaman yang dipublish bisa diakses di `{brand}.scail.id/{slug}`, dan satu halaman bisa dijadikan halaman utama brand (`{brand}.scail.id/`) | 1 |
| FR-09 | Tiap tombol dan gambar yang bisa diklik punya pengaturan event Meta/TikTok sendiri | 1 |
| FR-10 | Pengaturan tracking per brand: **satu atau lebih** Meta Pixel ID dan TikTok Pixel ID, GA4 ID, Clarity ID (kolom terstruktur, tombol + untuk menambah ID) | 1 |
| FR-10b | Kode kustom per brand dan per halaman, **bisa lebih dari satu** (tombol +). Tiap kode punya nama, posisi (`<head>` / sebelum `</body>`), dan status aktif | 1 |
| FR-11 | Link Shopee/Tokopedia/TikTok otomatis dibuka di app (universal link) bila opsi aktif | 1 |
| FR-12 | Parameter UTM dan `fbclid`/`ttclid` dari URL halaman diteruskan ke link tombol (bisa dimatikan per tombol) | 1 |
| FR-13 | Block form lead dengan validasi, redirect ke halaman thank-you atau WA | 1 |
| FR-14 | Lead inbox per brand: daftar, detail, sumber/UTM, status, catatan, tombol chat WA | 1 |
| FR-14b | Notifikasi email saat ada lead baru, ke satu atau lebih alamat email per brand | 2 |
| FR-15 | Rollback ke versi publish sebelumnya | 1 |
| FR-16 | Custom domain: subdomain brand via CNAME (Cloudflare for SaaS) | 2 |
| FR-17 | Custom domain: domain utama brand via zone di akun Cloudflare Scail (ganti NS) | 2 |
| FR-18 | Halaman "Tracking" per halaman: daftar tombol, event yang dipasang, status siap/belum | 2 |
| FR-19 | Pembuat link campaign dengan UTM | 2 |
| FR-20 | Export lead ke CSV dan XLSX | 2 |
| FR-21 | Tracker internal: page view, klik tombol, scroll depth, section view, form submit | 3 |
| FR-22 | Dashboard analytics: visitor, page view, klik per tombol, CTR tombol, conversion rate, tren harian, filter per UTM | 3 |
| FR-23 | Perbandingan performa per versi publish | 3 |
| FR-24 | Scroll depth dan drop-off per section | 3 |
| FR-25 | Meta Conversions API (server-side) dengan deduplikasi event_id | 3 |
| FR-26 | Export analytics ke CSV | 3 |
| FR-27 | Heatmap klik internal yang di-overlay di preview editor | 4 |
| FR-28 | A/B test antar varian halaman dengan pembagian traffic dan goal | 4 |
| FR-29 | Page Flow: canvas yang menghubungkan halaman (LP → thank-you, varian A/B) | 4 |
| FR-30 | Onboarding wizard pembuatan halaman (pilih tujuan → template → isi → cek tracking → publish) | 4 |
| FR-31 | AI optimizer: skor halaman dan rekomendasi dari data analytics (via 9router) | 5 |

### 3.2 Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-01 | Halaman publik: HTML di-cache di Cloudflare, purge saat publish. Bundle JS halaman publik < 30 KB gzip (tanpa pixel pihak ketiga) |
| NFR-02 | Gambar disajikan sebagai WebP, lebar 480/768/1080, `loading="lazy"` kecuali gambar pertama |
| NFR-03 | Halaman publik tidak memuat kode Puck editor. Render memakai `<Render>` atau renderer sendiri yang ringan |
| NFR-04 | Password di-hash dengan argon2id. Sesi via cookie `__Host-` (httpOnly, Secure, SameSite=Lax, tanpa atribut Domain) agar tidak terbaca atau tertimpa dari subdomain brand yang menjalankan kode kustom |
| NFR-05 | Semua query data brand difilter `brandId` di level server (tidak hanya di UI) |
| NFR-06 | Rate limit login (5x/15 menit per username+IP), endpoint form (per IP), dan endpoint event |
| NFR-07 | HTML dari pengguna (rich text) disanitasi sebelum render (Puck richtext memakai `dangerouslySetInnerHTML`, issue #1859) |
| NFR-08 | Data lead adalah data pribadi (UU PDP). Hanya anggota brand dan Super Admin yang bisa melihat. Akses dan export dicatat di audit log |
| NFR-09 | Event analytics tidak menyimpan IP mentah. Visitor diidentifikasi dengan ID acak di cookie first-party |
| NFR-10 | Token rahasia (CAPI token, Cloudflare API token) dienkripsi di database (AES-256-GCM, kunci di env) |
| NFR-11 | Backup database harian. Aset aman di R2, terpisah dari VPS |
| NFR-12 | UI dashboard dan editor berbahasa Indonesia (Puck Dictionary API) |

### 3.3 Batasan

- Berjalan di VPS yang sama dengan Velin dan Scail (6 vCPU, 11 GB RAM, sisa disk ±45 GB).
- Akses publik lewat Cloudflare Tunnel yang sudah dipakai `scail.id`.
- Cloudflare for SaaS paket non-Enterprise: 100 custom hostname gratis, $0,10/hostname setelahnya, **apex tidak didukung**. Domain utama brand ditangani dengan zone NS (FR-17).
- Puck masih versi 0.x. Versi dikunci exact di `package.json`, upgrade lewat uji regresi.

---

## 4. Core Features

### 4.1 Akun, brand, dan akses (Fase 1)

- Brand = workspace. Punya nama, slug (dipakai sebagai subdomain), logo, nomor WA default, dan pengaturan tracking.
- Slug yang dicadangkan dan tidak boleh dipakai brand: `www`, `lp`, `app`, `api`, `admin`, `mail`, `cdn`, `assets`, `origin`, `static`, `status`.
- Membership: user ↔ brand. Brand Account punya tepat satu membership (brand miliknya). Scail Operator bisa punya banyak membership. Super Admin mengakses semua brand tanpa membership.
- Super Admin bisa reset password, menonaktifkan akun, dan login sebagai pengguna lain untuk support (tercatat di audit log).

### 4.2 Editor halaman (Fase 1)

Editor Puck dengan pengaturan:
- **Root (halaman):** judul, meta description, gambar OG, favicon, warna/gambar latar, font (pilihan terbatas dari Google Fonts yang di-self-host), lebar kontainer (default 480px, mobile-first, terpusat di desktop), dan toggle "tampilkan di mesin pencari".
- Preview viewport: Mobile 390, Tablet 768, Desktop 1280.
- Outline panel untuk menyusun ulang block.
- Autosave draft tiap 5 detik setelah perubahan terakhir. Indikator "Tersimpan / Menyimpan…".
- Tombol Publish dengan ringkasan perubahan dan cek tracking (peringatan bila ada tombol tanpa event padahal brand punya Pixel).

### 4.3 Library block v1

| Block | Properti utama | Catatan |
|---|---|---|
| **Image** | gambar, alt, rasio (auto/1:1/4:5/9:16), radius, padding, link opsional + **ButtonAction** | Block yang paling sering dipakai |
| **Button** | label, sub-label, ikon (Shopee/Tokopedia/TikTok/WA/Lazada/Instagram/custom), warna latar & teks, ukuran, lebar penuh, animasi pulse opsional, **ButtonAction** | |
| **Button Stack** | daftar tombol (array), jarak antar tombol | Untuk bio IG |
| **Product Grid** | kolom (1/2), daftar produk: gambar, nama, harga, harga coret, badge, tombol (label + **ButtonAction**) | Dari pola Niera dan B Erl |
| **Heading / Text** | teks, level, perataan, warna, ukuran | Rich text dipakai seminimal mungkin |
| **Spacer / Divider** | tinggi, garis, warna | |
| **Logo Strip** | daftar gambar logo + link opsional, jumlah kolom | Offline/online store ala Trueve |
| **Video** | YouTube/TikTok embed atau file MP4 di R2, autoplay muted, poster | Lazy load |
| **Countdown** | tanggal berakhir, teks saat habis, gaya | Promo terbatas |
| **Lead Form** | field (nama, WA, email, kota, pilihan, teks), label tombol, tujuan setelah submit (thank-you page / WA / pesan), **event submit** | Belum dipakai di referensi, disiapkan |
| **Sticky CTA** | tombol yang menempel di bawah layar, muncul setelah scroll X% | Satu per halaman |
| **Section** (container) | latar warna/gambar, padding, slot berisi block lain | Nesting dibatasi 1 level untuk menghindari bug slot Puck |

### 4.4 ButtonAction dan event mapping (Fase 1)

Semua elemen yang bisa diklik memakai objek `ButtonAction` yang sama:

```ts
type ButtonAction = {
  type: "url" | "whatsapp" | "scroll" | "page";
  url?: string;                 // type=url
  waNumber?: string;            // type=whatsapp, default dari brand
  waMessage?: string;           // mendukung {page_title}, {utm_source}, {utm_campaign}
  targetBlockId?: string;       // type=scroll
  targetPageId?: string;        // type=page (halaman lain di brand yang sama)
  openInApp: boolean;           // ubah link marketplace jadi universal link
  forwardUtm: boolean;          // teruskan utm_* / fbclid / ttclid
  newTab: boolean;
  event: {
    meta?: MetaStandardEvent | { custom: string } | null;
    tiktok?: TikTokEvent | "auto" | null;   // "auto" = padanan dari event Meta
    ga4?: string | null;                    // nama event GA4, default "cta_click"
    value?: number;
    currency?: "IDR";
    contentName?: string;
  };
  trackingLabel: string;        // nama tombol di analytics, default = label tombol
};

type MetaStandardEvent =
  | "ViewContent" | "AddToWishlist" | "AddToCart" | "InitiateCheckout"
  | "Lead" | "Contact" | "CompleteRegistration" | "Purchase" | "Search" | "Subscribe";
```

Saat diklik, urutannya:
1. Kirim event ke semua Pixel yang aktif (`fbq('track', …, {eventID})` terkirim ke semua Meta Pixel ID yang di-init, `ttq.track` ke semua TikTok Pixel, `gtag('event', …)`), dengan `eventID` yang sama untuk deduplikasi CAPI di Fase 3.
2. Kirim event klik ke tracker internal (`navigator.sendBeacon`).
3. Navigasi setelah event terkirim atau maksimal 300 ms.

Padanan event Meta → TikTok (mode `auto`):

| Meta | TikTok |
|---|---|
| ViewContent | ViewContent |
| AddToWishlist | AddToWishlist |
| AddToCart | AddToCart |
| InitiateCheckout | InitiateCheckout |
| Lead | SubmitForm |
| Contact | Contact |
| CompleteRegistration | CompleteRegistration |
| Purchase | CompletePayment |

Event halaman otomatis: `PageView` (Meta/TikTok/GA4) saat halaman dibuka. `ViewContent` opsional per halaman.

### 4.4b Pixel terstruktur dan kode kustom (Fase 1)

**Pixel terstruktur (disarankan untuk Meta dan TikTok).** Di pengaturan tracking brand ada daftar Meta Pixel ID dan daftar TikTok Pixel ID, masing-masing dengan tombol + untuk menambah ID. Sistem memuat base code tiap platform satu kali, men-`init` semua ID, mengirim satu PageView, lalu mengirim event tombol ke semua ID tersebut. Override per halaman tersedia: halaman bisa memakai semua pixel brand atau memilih sebagian.

**Kode kustom (untuk platform lain).** Daftar blok kode dengan tombol +, di dua level:

| Level | Berlaku untuk | Contoh pemakaian |
|---|---|---|
| Brand | Semua halaman brand | GA4 versi lengkap, Google Ads tag, Snap/Pinterest pixel, verifikasi domain |
| Halaman | Satu halaman saja | Chat widget, script khusus promo |

Tiap blok kode punya: nama, posisi (`<head>` atau sebelum `</body>`), status aktif/nonaktif, dan urutan.

**Aturan anti-double trigger:**
- Saat kode kustom disimpan, sistem memindai base code Meta (`fbq('init', …)`) dan TikTok (`ttq.load(…)`).
- Bila ditemukan, kode tersebut **tidak disimpan sebagai kode kustom**. Dashboard menawarkan "Pindahkan ke Pixel terstruktur": ID-nya diambil dan ditambahkan ke daftar Pixel ID, potongan base code dibuang.
- Alasannya: base code Meta/TikTok yang ditempel manual selalu membawa `PageView` sendiri. Karena semua pixel di halaman berbagi satu `fbq`/`ttq`, PageView itu terkirim ke **semua** pixel, termasuk yang dimuat sistem, sehingga PageView tercatat ganda.
- Tag GA4 (`gtag('config', …)`) dengan ID yang sama dengan kolom GA4 juga diberi peringatan.
- Kode kustom hanya disisipkan di halaman publik. Tidak dijalankan di editor maupun preview.
- Setiap perubahan kode kustom dicatat di audit log.

### 4.5 Template awal (Fase 1)

| Template | Untuk | Isi |
|---|---|---|
| Bio IG | Niera bio, link-in-bio brand lain | Image (cover), Button Stack (Shopee, Tokopedia, TikTok, WA), Logo Strip opsional |
| Katalog Produk | Niera order | Image (hero), Product Grid 2 kolom, Image (penutup), Button besar |
| Sales Page Promo | Rijau Snack | Image, Button, Image (paket 1), Button, Image (paket 2), Button, Image (best seller), Image (garansi), Sticky CTA |

Template disimpan sebagai data Puck di tabel `Template`. Super Admin bisa menjadikan halaman mana pun sebagai template.

### 4.6 Publish dan hosting (Fase 1)

- Publish menyimpan `PageVersion` (data JSON beku + nomor versi), mengubah `Page.publishedVersionId`, lalu purge cache Cloudflare untuk URL halaman tersebut.
- Halaman publik dirender di server dari versi yang dipublish, di-cache Next (cache tag per halaman) dan Cloudflare (`Cache-Control: s-maxage`).
- Status halaman: `draft`, `published`, `unpublished` (404), `archived`.
- Halaman boleh diindeks Google secara default (termasuk bio IG). Toggle `noindex` tersedia per halaman, misalnya untuk varian A/B atau halaman promo sementara.
- `sitemap.xml` per brand berisi halaman yang dipublish dan tidak `noindex`.

### 4.7 Lead inbox (Fase 1 dasar, Fase 2 lengkap)

- Fase 1: daftar lead per brand, detail (isi form, halaman asal, versi, UTM, waktu), status (`new`, `contacted`, `interested`, `closed_won`, `closed_lost`, `spam`), catatan, tombol "Chat WA" (`wa.me` dengan pesan template).
- Fase 2: filter (status, halaman, UTM, tanggal), bulk ubah status, export CSV/XLSX.
- Form dan lead inbox adalah fitur cadangan. Pilot (Niera, Rijau) memakai tombol marketplace, bukan form.
- Notifikasi email lead baru (Fase 2): dikirim lewat Resend dari `notifikasi@scail.id` ke daftar email penerima per brand (diatur Super Admin atau akun brand). Isi email: nama, nomor WA, halaman asal, UTM, dan tombol "Buka di inbox" serta "Chat WA". Bila pengiriman gagal, dicoba ulang maksimal 3 kali lewat antrean job. Lead tetap tersimpan walau email gagal.
- Anti-spam: honeypot, rate limit per IP, validasi nomor WA Indonesia.

### 4.8 Custom domain (Fase 2)

| Kasus | Cara | Contoh |
|---|---|---|
| Default | Wildcard `*.scail.id` di zone Scail | `niera.scail.id/order` |
| Subdomain brand | Cloudflare for SaaS custom hostname. Brand menambah CNAME | `lp.nierastudio.id CNAME connect.scail.id` |
| Domain utama brand | Domain ditambahkan sebagai zone di akun Cloudflare Scail. Brand ganti NS. Record lama diimpor dan dicek | `nierastudio.id` |

Alur di dashboard: masukkan domain → sistem mendeteksi subdomain atau apex → tampilkan instruksi → cek otomatis tiap 5 menit sampai 72 jam → status `pending` / `active` / `failed` → pilih halaman yang menjadi halaman utama domain tersebut.

Untuk opsi NS, dashboard menampilkan record yang diimpor Cloudflare (terutama MX, TXT/SPF, DKIM) dan meminta konfirmasi akun brand sebelum instruksi ganti NS ditampilkan.

### 4.9 Tracking dan analytics (Fase 2–3)

- Script tracker internal (< 4 KB) disisipkan di setiap halaman publik. Mengirim ke `/_e` di host yang sama (first-party, tidak mudah terblokir ad blocker).
- Event: `page_view`, `click` (blockId, trackingLabel), `scroll` (25/50/75/100%), `section_view` (block terlihat ≥ 50% selama ≥ 1 detik), `form_submit`.
- Atribusi: UTM, referrer, `fbclid`/`ttclid` disimpan di sesi pertama (first touch) dan sesi terakhir (last touch).
- Dashboard per halaman: kartu metrik, grafik harian, tabel tombol (klik, CTR), funnel section (berapa persen pengunjung mencapai tiap block), perbandingan versi.
- Clarity opsional per brand (tinggal isi Clarity ID) sebagai heatmap cepat sebelum heatmap internal (Fase 4) siap.

### 4.10 Fitur Fase 4–5

- **Heatmap internal:** posisi klik disimpan relatif terhadap block (`blockId`, x%, y%, bucket lebar layar), lalu di-overlay di preview editor.
- **A/B test:** satu "eksperimen" punya 2–3 varian halaman, pembagian traffic di proxy berdasarkan cookie, goal berupa event tertentu. Smart Split (bandit) setelah data minimal tercapai.
- **Page Flow:** canvas (React Flow) yang memperlihatkan halaman, varian, dan tujuan tombol.
- **AI optimizer:** mengirim struktur halaman + data per block + funnel ke model via 9router, mengembalikan skor dan rekomendasi yang bisa diterapkan sebagai draft baru.

---

## 5. User Flow

### 5.1 Setup brand oleh Super Admin

```mermaid
flowchart LR
  A[Login Super Admin] --> B[Buat brand<br/>nama, slug, WA]
  B --> C[Isi tracking<br/>Pixel, TikTok, GA4, Clarity]
  C --> D[Buat 1 akun brand<br/>username + password awal]
  D --> E[Kirim kredensial ke client]
  E --> F[Client login<br/>wajib ganti password]
```

### 5.2 Membuat dan publish halaman

```mermaid
flowchart TD
  A[Dashboard brand] --> B{Halaman baru}
  B -->|Dari template| C[Pilih template]
  B -->|Kosong| D[Editor kosong]
  C --> E[Editor Puck]
  D --> E
  E --> F[Upload gambar, atur tombol + event]
  F --> G[Preview mobile/desktop]
  G --> H[Publish]
  H --> I{Cek tracking}
  I -->|Ada tombol tanpa event| J[Peringatan, boleh lanjut]
  I -->|OK| K[Versi baru live]
  J --> K
  K --> L[Salin link / buat link campaign UTM]
```

### 5.3 Pengunjung dari iklan

```mermaid
flowchart LR
  A[Klik iklan Meta/TikTok] --> B[niera.scail.id/order?utm_...&fbclid=...]
  B --> C[Halaman tampil dari cache CF<br/>PageView ke Pixel + tracker]
  C --> D[Scroll, lihat banner<br/>scroll & section_view]
  D --> E[Klik 'Cek di Shopee']
  E --> F[Event AddToWishlist ke Pixel<br/>click ke tracker]
  F --> G[Buka app Shopee<br/>dengan UTM diteruskan]
```

### 5.4 Lead masuk dan follow up

```mermaid
flowchart LR
  A[Isi form di LP] --> B[Lead tersimpan<br/>status new]
  B --> C[Event Lead ke Pixel]
  B --> D[Redirect thank-you / WA]
  B --> E[Inbox brand]
  E --> F[Klik Chat WA]
  F --> G[Ubah status + catatan]
```

### 5.5 Menghubungkan domain sendiri (Fase 2)

```mermaid
flowchart TD
  A[Masukkan domain] --> B{Subdomain atau domain utama?}
  B -->|lp.brand.com| C[Tampilkan CNAME ke connect.scail.id]
  B -->|brand.com| D[Buat zone di Cloudflare Scail<br/>impor record lama]
  D --> E[Client cek record email<br/>lalu konfirmasi]
  E --> F[Tampilkan 2 nameserver Cloudflare]
  C --> G[Cek otomatis tiap 5 menit]
  F --> G
  G -->|aktif| H[SSL terbit, pilih halaman utama domain]
  G -->|72 jam gagal| I[Status failed + petunjuk]
```

---

## 6. Architecture

### 6.1 Gambaran besar

```mermaid
flowchart LR
  V[Pengunjung] --> CF
  U[Tim Scail / Client] --> CF
  subgraph CF[Cloudflare]
    DNS[DNS scail.id<br/>*.scail.id wildcard]
    SAAS[Cloudflare for SaaS<br/>custom hostnames]
    Z[Zone domain brand<br/>opsi NS]
    CACHE[Cache + WAF]
    R2[(R2<br/>gambar & video)]
  end
  CF --> T[Cloudflare Tunnel<br/>cloudflared di VPS]
  T --> APP[Next.js app<br/>:4005]
  APP --> PG[(PostgreSQL 17<br/>cluster sendiri :5436)]
  APP --> R2
  APP -.Fase 3.-> CAPI[Meta Conversions API]
  APP -.Fase 5.-> NR[9router]
  APP --> CFAPI[Cloudflare API<br/>purge, custom hostname, zone]
  V -->|gambar| R2
```

### 6.2 Routing berdasarkan host

Satu aplikasi Next.js melayani dua jenis host:

| Host | Isi |
|---|---|
| `lp.scail.id` | Dashboard, editor, API internal |
| `{slug}.scail.id` | Halaman publik brand |
| Custom hostname / zone brand | Halaman publik brand |
| `assets.scail.id` | Custom domain bucket R2 |

`proxy.ts` (pengganti `middleware.ts` di Next 16, diverifikasi saat build) membaca header `Host`:
- `lp.scail.id` → route group `(app)`.
- `*.scail.id` → rewrite ke `/_site/{brandSlug}/{path}`.
- Host lain → lookup tabel `Domain` (di-cache di memori 60 detik) → rewrite ke `/_site/{brandSlug}/{path}`, atau 404.

### 6.3 Perubahan konfigurasi Cloudflare dan tunnel

Konfigurasi `~/.cloudflared/config.yml` saat ini hanya punya `scail.id` dan `www.scail.id` dengan catch-all `http_status:404`. Perubahan yang dibutuhkan:

```yaml
ingress:
  - hostname: scail.id
    service: http://localhost:4003
  - hostname: www.scail.id
    service: http://localhost:4003
  - hostname: lp.scail.id
    service: http://localhost:4005
  - hostname: "*.scail.id"
    service: http://localhost:4005
  - service: http://localhost:4005   # custom hostname brand (Fase 2)
```

DNS di zone `scail.id`:
- `lp` dan `*` → CNAME ke tunnel (proxied). Universal SSL Cloudflare sudah mencakup `*.scail.id` satu level.
- `connect` → CNAME ke tunnel, dijadikan fallback origin Cloudflare for SaaS (Fase 2).
- `assets` → custom domain R2.

Spike teknis sebelum Fase 2: memastikan custom hostname Cloudflare for SaaS bisa memakai fallback origin yang mengarah ke tunnel.

### 6.4 Strategi render halaman publik

1. Request masuk. Cloudflare mengembalikan HTML dari cache bila ada.
2. Bila tidak ada, Next merender `PageVersion` yang dipublish menjadi HTML (Server Component, tanpa JS editor). Hasilnya di-cache dengan tag `page:{id}`.
3. Saat publish: `revalidateTag('page:{id}')` + purge Cloudflare untuk URL terkait.
4. JS di halaman publik hanya: tracker internal, handler ButtonAction, Pixel/GA4 yang diaktifkan brand, serta Countdown dan Sticky CTA bila dipakai.

### 6.5 Penyimpanan aset

- Upload: browser minta presigned URL → upload asli ke R2 `raw/` → server (sharp) membuat WebP 480/768/1080 → simpan ke `img/{brandId}/{assetId}-{w}.webp` → catat di tabel `Asset`.
- Disajikan dari `assets.scail.id`, di-cache Cloudflare dengan `immutable`.

### 6.6 Analytics

- Endpoint `/_e` menerima batch event (JSON, maks 20 per request), validasi Zod, insert ke `Event` (partisi bulanan).
- Job rollup tiap 15 menit membuat `PageDailyStat` dan `BlockDailyStat`. Dashboard membaca tabel rollup.
- Event mentah disimpan 13 bulan, lalu partisi lama di-drop.

---

## 7. Sequence Diagrams

### 7.1 Login

```mermaid
sequenceDiagram
  actor U as Pengguna
  participant A as App (lp.scail.id)
  participant DB as Postgres
  U->>A: POST /api/auth/login {username, password}
  A->>A: Rate limit (username+IP)
  alt Melebihi batas
    A-->>U: 429 Terlalu banyak percobaan
  end
  A->>DB: Ambil User by username
  A->>A: argon2.verify
  alt Salah / nonaktif
    A-->>U: 401 Username atau password salah
  else Benar
    A->>DB: Buat Session (token hash, expiry 30 hari)
    A-->>U: Set-Cookie session (httpOnly, Secure)
    opt mustChangePassword
      A-->>U: Redirect /akun/ganti-password
    end
  end
```

### 7.2 Upload gambar

```mermaid
sequenceDiagram
  actor E as Editor
  participant A as App
  participant R2 as Cloudflare R2
  participant DB as Postgres
  E->>A: POST /api/brands/:id/assets/presign {filename, type, size}
  A->>A: Cek akses brand, tipe (jpg/png/webp/gif/mp4), ukuran ≤ 15 MB
  A-->>E: presigned PUT URL raw/{key}
  E->>R2: PUT file
  E->>A: POST /api/brands/:id/assets/complete {key}
  A->>R2: GET raw/{key}
  A->>A: sharp → WebP 480/768/1080, baca dimensi
  A->>R2: PUT img/{brandId}/{assetId}-{w}.webp
  A->>DB: INSERT Asset
  A-->>E: {assetId, urls, width, height}
  alt Proses gagal
    A->>DB: Asset status=failed
    A-->>E: 422 Gambar tidak bisa diproses
  end
```

### 7.3 Publish halaman

```mermaid
sequenceDiagram
  actor E as Editor
  participant A as App
  participant DB as Postgres
  participant CF as Cloudflare API
  E->>A: POST /api/pages/:id/publish {draftRevision}
  A->>DB: Ambil Page + draft
  alt draftRevision tidak cocok
    A-->>E: 409 Ada perubahan lebih baru, muat ulang
  end
  A->>A: Validasi data Puck (Zod per block), sanitasi HTML
  A->>A: Hitung peringatan tracking
  A->>DB: Transaksi: INSERT PageVersion (n+1), UPDATE Page.publishedVersionId, INSERT AuditLog
  A->>A: revalidateTag(page:id)
  A->>CF: Purge URL halaman (semua host brand)
  alt Purge gagal
    A->>DB: Catat retry job
    Note over A,CF: Cache CF max 5 menit, halaman tetap terbarui setelahnya
  end
  A-->>E: 200 {version, url, warnings}
```

### 7.4 Pengunjung membuka halaman dan klik tombol

```mermaid
sequenceDiagram
  actor V as Pengunjung
  participant CF as Cloudflare
  participant A as App
  participant DB as Postgres
  participant M as Meta/TikTok Pixel
  V->>CF: GET niera.scail.id/order?utm_source=fb&fbclid=...
  alt Cache hit
    CF-->>V: HTML
  else Cache miss
    CF->>A: GET (Host: niera.scail.id)
    A->>A: proxy.ts: host → brand niera → rewrite /_site/niera/order
    A->>DB: Ambil PageVersion yang dipublish
    A-->>CF: HTML + Cache-Control
    CF-->>V: HTML
  end
  V->>M: PageView
  V->>A: POST /_e [page_view] (sendBeacon)
  A->>DB: INSERT Event
  V->>V: Klik "Cek di Shopee"
  V->>M: fbq track AddToWishlist {eventID}
  V->>A: POST /_e [click blockId, eventID]
  V->>V: Buka universal link Shopee + UTM
```

### 7.5 Submit form lead

```mermaid
sequenceDiagram
  actor V as Pengunjung
  participant A as App
  participant DB as Postgres
  participant M as Meta Pixel
  participant C as Meta CAPI (Fase 3)
  V->>A: POST /_f/:pageId {fields, honeypot, visitorId, utm, eventID}
  A->>A: Rate limit IP, cek honeypot, validasi field
  alt Spam / invalid
    A-->>V: 422 (honeypot: 200 palsu, lead status=spam)
  end
  A->>DB: INSERT Lead + Event form_submit
  A-->>V: 200 {redirect}
  V->>M: fbq track Lead {eventID}
  opt Fase 2: notifikasi email
    A->>DB: INSERT Job send_lead_email
    Note over A: Worker kirim via Resend, retry maks 3x
  end
  opt Fase 3: CAPI aktif
    A->>C: POST event Lead {event_id sama, hashed phone/email, fbc, fbp}
    alt CAPI gagal
      A->>DB: Simpan ke antrean retry (maks 3x)
    end
  end
  V->>V: Redirect thank-you / wa.me
```

### 7.6 Menghubungkan subdomain brand (Fase 2)

```mermaid
sequenceDiagram
  actor O as Akun Brand
  participant A as App
  participant CF as Cloudflare for SaaS
  participant DB as Postgres
  O->>A: POST /api/brands/:id/domains {hostname: lp.nierastudio.id}
  A->>A: Validasi format, cek belum dipakai
  A->>CF: Create custom hostname (ssl: http, dv)
  CF-->>A: {id, status: pending}
  A->>DB: INSERT Domain (kind=saas, status=pending)
  A-->>O: Instruksi CNAME lp → connect.scail.id
  loop Tiap 5 menit, maks 72 jam
    A->>CF: Get custom hostname status
    alt active
      A->>DB: Domain status=active
    end
  end
  alt Timeout
    A->>DB: Domain status=failed
    A-->>O: Notifikasi gagal + petunjuk
  end
```

### 7.7 Menghubungkan domain utama brand via NS (Fase 2)

```mermaid
sequenceDiagram
  actor O as Akun Brand
  participant A as App
  participant CF as Cloudflare API
  participant DB as Postgres
  O->>A: POST /api/brands/:id/domains {hostname: nierastudio.id}
  A->>CF: Create zone (akun Scail, plan free, jump_start=true)
  CF-->>A: {zoneId, name_servers, status: pending}
  A->>CF: List DNS records (hasil impor)
  A->>DB: INSERT Domain (kind=zone, status=awaiting_review)
  A-->>O: Tampilkan record impor (MX, TXT, A, CNAME)
  O->>A: Konfirmasi record benar (+ tambah record yang kurang)
  A->>CF: Buat/ubah record, @ dan www → tunnel (proxied)
  A->>DB: status=pending_ns
  A-->>O: Ganti NS di registrar ke ns1/ns2 Cloudflare
  loop Tiap 15 menit, maks 72 jam
    A->>CF: Get zone status
    alt active
      A->>DB: status=active
    end
  end
```

---

## 8. Database Schema

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ Membership : has
  Brand ||--o{ Membership : has
  Brand ||--|| TrackingConfig : has
  Brand ||--o{ Page : owns
  Brand ||--o{ Asset : owns
  Brand ||--o{ Domain : owns
  Brand ||--o{ Lead : receives
  Page ||--o{ PageVersion : has
  Page ||--o{ Lead : source
  PageVersion ||--o{ Lead : source
  Lead ||--o{ LeadNote : has
  User ||--o{ LeadNote : writes
  Page ||--o{ Event : tracked
  Page ||--o{ PageDailyStat : rollup
  Page ||--o{ BlockDailyStat : rollup
  Domain }o--o| Page : home_page
  Template }o--|| User : created_by
  User ||--o{ AuditLog : acts
  Brand ||--o{ AuditLog : scope
  Brand ||--o{ Experiment : runs
  Brand ||--o{ CustomCode : has
  Page ||--o{ CustomCode : has
  Experiment ||--o{ ExperimentVariant : has
  ExperimentVariant }o--|| Page : uses

  User {
    string id PK
    string username UK
    string name
    string passwordHash
    PlatformRole platformRole "SUPER_ADMIN | OPERATOR | NONE"
    boolean mustChangePassword
    boolean active
    datetime lastLoginAt
    datetime createdAt
  }
  Session {
    string id PK
    string userId FK
    string tokenHash UK
    string impersonatorId "nullable"
    datetime expiresAt
    datetime createdAt
  }
  Brand {
    string id PK
    string slug UK "subdomain"
    string name
    string logoAssetId "nullable"
    string defaultWaNumber
    string homePageId "nullable, halaman utama slug.scail.id"
    boolean active
    datetime createdAt
  }
  Membership {
    string id PK
    string userId FK
    string brandId FK
    BrandRole role "BRAND_ACCOUNT | OPERATOR"
    datetime createdAt
  }
  TrackingConfig {
    string brandId PK
    string_array metaPixelIds
    string metaCapiTokenEnc "encrypted"
    string metaTestEventCode
    string_array tiktokPixelIds
    string ga4MeasurementId
    string clarityProjectId
    string_array leadNotifyEmails
    boolean forwardUtmDefault
    boolean openInAppDefault
  }
  Page {
    string id PK
    string brandId FK
    string slug "unik per brand"
    string title
    PageStatus status "DRAFT | PUBLISHED | UNPUBLISHED | ARCHIVED"
    json draftData "data Puck"
    int draftRevision
    string publishedVersionId FK
    boolean noindex "default false"
    string_array pixelOverride "nullable, subset ID pixel brand"
    string updatedById FK
    datetime updatedAt
    datetime createdAt
  }
  PageVersion {
    string id PK
    string pageId FK
    int version
    json data "beku"
    json meta "title, og, fonts"
    string publishedById FK
    datetime publishedAt
  }
  CustomCode {
    string id PK
    string brandId FK
    string pageId FK "nullable, null = level brand"
    string name
    CodePosition position "HEAD | BODY_END"
    string html
    boolean active
    int sortOrder
    string updatedById FK
    datetime updatedAt
  }
  Template {
    string id PK
    string name
    string objective "BIO | CATALOG | SALES"
    json data
    string thumbnailAssetId
    string createdById FK
    datetime createdAt
  }
  Asset {
    string id PK
    string brandId FK
    string kind "IMAGE | VIDEO"
    string originalKey
    json variants "w480, w768, w1080"
    int width
    int height
    int bytes
    AssetStatus status "PROCESSING | READY | FAILED"
    string uploadedById FK
    datetime createdAt
  }
  Domain {
    string id PK
    string brandId FK
    string hostname UK
    DomainKind kind "SAAS_HOSTNAME | ZONE"
    DomainStatus status "PENDING | AWAITING_REVIEW | PENDING_NS | ACTIVE | FAILED | REMOVED"
    string cfHostnameId "nullable"
    string cfZoneId "nullable"
    json nameServers
    string homePageId FK "nullable"
    datetime lastCheckedAt
    datetime activatedAt
  }
  Lead {
    string id PK
    string brandId FK
    string pageId FK
    string pageVersionId FK
    json fields
    string name
    string phone
    string email
    LeadStatus status "NEW | CONTACTED | INTERESTED | CLOSED_WON | CLOSED_LOST | SPAM"
    json attribution "utm first/last, referrer, fbclid, ttclid"
    string visitorId
    string eventId "dedup CAPI"
    datetime createdAt
    datetime updatedAt
  }
  LeadNote {
    string id PK
    string leadId FK
    string userId FK
    string body
    datetime createdAt
  }
  Event {
    bigint id PK
    datetime ts "partition key, bulanan"
    string brandId
    string pageId
    string pageVersionId
    string visitorId
    string sessionId
    EventType type "PAGE_VIEW | CLICK | SCROLL | SECTION_VIEW | FORM_SUBMIT"
    string blockId "nullable"
    string trackingLabel "nullable"
    int scrollPct "nullable"
    float clickX "Fase 4"
    float clickY "Fase 4"
    string device "mobile | tablet | desktop"
    json utm
    string referrerHost
    string country
  }
  PageDailyStat {
    string pageId PK
    date day PK
    string pageVersionId PK
    int visitors
    int pageViews
    int clicks
    int formSubmits
    int scroll25
    int scroll50
    int scroll75
    int scroll100
  }
  BlockDailyStat {
    string pageId PK
    date day PK
    string pageVersionId PK
    string blockId PK
    int views
    int clicks
  }
  AuditLog {
    bigint id PK
    string userId FK
    string brandId FK "nullable"
    string action "page.publish, lead.export, user.impersonate, ..."
    string targetType
    string targetId
    json meta
    datetime createdAt
  }
  Experiment {
    string id PK
    string brandId FK
    string name
    string entrySlug
    string goalEvent
    ExperimentMode mode "FIXED | SMART"
    ExperimentStatus status "DRAFT | RUNNING | STOPPED"
    datetime startedAt
  }
  ExperimentVariant {
    string id PK
    string experimentId FK
    string pageId FK
    int weight
    string label
  }
```

Catatan:
- `Experiment` dan `ExperimentVariant` baru dibuat di Fase 4, dicantumkan di sini agar desain awal tidak perlu dirombak.
- `Event` dibuat sebagai tabel partisi PostgreSQL (`PARTITION BY RANGE (ts)`) lewat migrasi SQL manual, karena Prisma belum mendukung partisi secara deklaratif.
- Indeks penting: `Page(brandId, slug)` unik, `Lead(brandId, status, createdAt)`, `Event(pageId, ts)`, `Domain(hostname)` unik.

---

## 9. Tech Stack

Disamakan dengan stack Scail agar perawatan mudah. Versi exact dikunci saat scaffold dan API library diverifikasi lewat dokumentasi terbaru (context7) sebelum ditulis.

| Lapisan | Pilihan | Catatan |
|---|---|---|
| Framework | Next.js 16 (App Router), React 19.2, TypeScript | Sama dengan Scail (16.2.x) |
| Editor | `@puckeditor/core` 0.23.x (exact) | MIT. Dictionary API untuk UI Bahasa Indonesia |
| Styling | Tailwind CSS v4, shadcn/ui, lucide-react | Dashboard. Halaman publik memakai CSS minimal |
| Validasi | Zod 4 | Skema props tiap block, API, event |
| ORM / DB | Prisma 7 + `@prisma/adapter-pg`, PostgreSQL 17 | Cluster sendiri di port 5436, pola sama dengan Scail (:5434) |
| Auth | Implementasi sendiri: argon2id (`@node-rs/argon2`), tabel Session | Tidak ada signup publik, cukup sederhana |
| Storage | Cloudflare R2 via `@aws-sdk/client-s3` + presigned URL | Custom domain `assets.scail.id` |
| Gambar | `sharp` | WebP multi-ukuran |
| Export | `exceljs` (XLSX), CSV stream | Fase 2 |
| Email | Resend (`resend` SDK), pengirim `notifikasi@scail.id` | Fase 2. Butuh record DNS Resend (SPF/DKIM) di zone `scail.id` |
| Cloudflare | REST API: cache purge, custom hostnames, zones, DNS records | Token terbatas per izin |
| Tunnel | `cloudflared` (tunnel `scail-web` yang sudah ada) | Tambah ingress |
| Proses | systemd user service `scail-lp.service` (:4005) + `scail-lp-db.service` | Linger sudah aktif |
| Job | Worker ringan di proses terpisah (`scail-lp-worker.service`) dengan tabel `Job` di Postgres | Rollup analytics, cek domain, retry purge/CAPI |
| Grafik | Recharts | Dashboard analytics |
| Flow canvas | React Flow (`@xyflow/react`) | Fase 4 |
| AI | 9router (OpenAI-compatible) | Fase 5 |
| Testing | Vitest (unit), Playwright (E2E editor + halaman publik) | |

---

## 10. API Routes

Semua route dashboard berada di host `lp.scail.id` dan membutuhkan sesi, kecuali disebut lain. Route publik berada di host brand.

### 10.1 Auth & akun

| Method | Path | Akses | Fungsi |
|---|---|---|---|
| POST | `/api/auth/login` | Publik | Login |
| POST | `/api/auth/logout` | Sesi | Logout |
| GET | `/api/me` | Sesi | Profil + daftar brand |
| POST | `/api/me/password` | Sesi | Ganti password |

### 10.2 Admin (Super Admin)

| Method | Path | Fungsi |
|---|---|---|
| GET / POST | `/api/admin/users` | Daftar / buat user |
| PATCH | `/api/admin/users/:id` | Ubah peran, nonaktifkan, reset password |
| POST | `/api/admin/users/:id/impersonate` | Login sebagai user (audit) |
| GET / POST | `/api/admin/brands` | Daftar / buat brand |
| PATCH | `/api/admin/brands/:id` | Ubah brand |
| POST / DELETE | `/api/admin/brands/:id/members` | Set akun brand, assign / lepas Operator |
| GET / POST / PATCH | `/api/admin/templates` | Kelola template |

### 10.3 Brand

| Method | Path | Akses | Fungsi |
|---|---|---|---|
| GET / PATCH | `/api/brands/:brandId` | Akun brand / Scail | Detail, ubah profil |
| GET / PUT | `/api/brands/:brandId/tracking` | Akun brand / Scail | Pengaturan Pixel, TikTok, GA4, Clarity, CAPI |
| POST | `/api/brands/:brandId/tracking/test` | Akun brand / Scail | Kirim test event (Meta test_event_code) |
| GET / POST | `/api/brands/:brandId/custom-codes` | Akun brand / Scail | Daftar / tambah kode kustom level brand |
| PATCH / DELETE | `/api/custom-codes/:codeId` | Akun brand / Scail | Ubah, aktif/nonaktif, urutkan, hapus |
| POST | `/api/custom-codes/scan` | Akun brand / Scail | Pindai kode sebelum disimpan (deteksi base code Meta/TikTok/GA4) |
| GET / PUT | `/api/brands/:brandId/lead-notify` | Akun brand / Scail | Daftar email penerima notifikasi lead (Fase 2) |

### 10.4 Halaman

| Method | Path | Fungsi |
|---|---|---|
| GET / POST | `/api/brands/:brandId/pages` | Daftar / buat halaman (dari template atau kosong) |
| GET / PATCH / DELETE | `/api/pages/:pageId` | Detail, ubah meta/slug, arsipkan |
| PUT | `/api/pages/:pageId/draft` | Simpan draft (`draftRevision` untuk cegah tabrakan) |
| POST | `/api/pages/:pageId/publish` | Publish versi baru |
| POST | `/api/pages/:pageId/unpublish` | Turunkan halaman |
| POST | `/api/pages/:pageId/duplicate` | Duplikat halaman |
| GET | `/api/pages/:pageId/versions` | Riwayat versi |
| POST | `/api/pages/:pageId/versions/:versionId/restore` | Jadikan draft / publish ulang versi lama |
| GET | `/api/pages/:pageId/tracking-check` | Daftar tombol + event + peringatan |
| GET / POST | `/api/pages/:pageId/custom-codes` | Daftar / tambah kode kustom level halaman |

### 10.5 Aset

| Method | Path | Fungsi |
|---|---|---|
| POST | `/api/brands/:brandId/assets/presign` | Presigned URL upload |
| POST | `/api/brands/:brandId/assets/complete` | Proses gambar setelah upload |
| GET | `/api/brands/:brandId/assets` | Library aset |
| DELETE | `/api/assets/:assetId` | Hapus (ditolak bila dipakai di versi publish) |

### 10.6 Lead

| Method | Path | Fungsi | Fase |
|---|---|---|---|
| GET | `/api/brands/:brandId/leads` | Daftar + filter | 1 |
| GET / PATCH | `/api/leads/:leadId` | Detail, ubah status | 1 |
| POST | `/api/leads/:leadId/notes` | Tambah catatan | 1 |
| PATCH | `/api/brands/:brandId/leads/bulk` | Bulk ubah status | 2 |
| GET | `/api/brands/:brandId/leads/export?format=csv\|xlsx` | Export (audit) | 2 |

### 10.7 Domain (Fase 2)

| Method | Path | Fungsi |
|---|---|---|
| GET / POST | `/api/brands/:brandId/domains` | Daftar / tambah domain |
| GET | `/api/domains/:domainId` | Status + instruksi + record impor |
| POST | `/api/domains/:domainId/confirm-records` | Konfirmasi record (opsi NS) |
| POST | `/api/domains/:domainId/check` | Cek ulang sekarang |
| PATCH | `/api/domains/:domainId` | Pilih halaman utama |
| DELETE | `/api/domains/:domainId` | Lepas domain |

### 10.8 Analytics (Fase 3)

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/pages/:pageId/analytics?from&to&version&utm_source` | Ringkasan + tren |
| GET | `/api/pages/:pageId/analytics/blocks` | Klik & view per block, funnel section |
| GET | `/api/pages/:pageId/analytics/versions` | Perbandingan versi |
| GET | `/api/pages/:pageId/analytics/export` | CSV |
| GET | `/api/pages/:pageId/heatmap?device&version` | Titik klik per block (Fase 4) |
| POST | `/api/brands/:brandId/campaign-links` | Buat link UTM (Fase 2) |

### 10.9 Route publik (host brand)

| Method | Path | Fungsi |
|---|---|---|
| GET | `/` dan `/:slug` | Halaman publik (rewrite internal ke `/_site/:brand/:slug`) |
| POST | `/_e` | Terima batch event tracker |
| POST | `/_f/:pageId` | Submit form lead |
| GET | `/robots.txt`, `/sitemap.xml` | Per brand, hormati `noindex` |

### 10.10 Internal

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/health` | Health check (DB, R2) |
| POST | `/api/internal/purge-retry` | Dipanggil worker |

---

## 11. Fase dan milestone

| Fase | Isi | Selesai bila |
|---|---|---|
| **0. Fondasi** | Repo, scaffold Next, PG cluster :5436, Prisma schema awal, auth, admin user/brand, R2 bucket + `assets.scail.id`, systemd service, ingress tunnel `lp` + `*`, CI lint/test | Super Admin bisa login di `lp.scail.id`, membuat brand dan akun |
| **1. MVP publish** | Editor Puck + 12 block + ButtonAction, 3 template, upload gambar, autosave, publish/versi/rollback, render publik + cache + purge, tracking config + Pixel/TikTok/GA4/Clarity, form + lead inbox dasar | Niera bio + order dan Rijau sales page live di `*.scail.id`, event terverifikasi di Meta Events Manager (Test Events) |
| **2. Domain & tracking rapi** | Custom domain (CNAME + NS), halaman tracking-check, link campaign UTM, lead inbox lengkap + export | Niera pindah dari `merchant.id` ke domain sendiri tanpa downtime |
| **3. Analytics** | Tracker internal, rollup, dashboard, scroll/drop-off per section, perbandingan versi, CAPI, export analytics | Dashboard menampilkan klik per tombol dan funnel section untuk halaman pilot |
| **4. Optimasi** | Heatmap internal di editor, A/B + Smart Split, Page Flow, onboarding wizard | Satu A/B test pilot berjalan sampai ada pemenang |
| **5. AI** | AI optimizer via 9router | Rekomendasi bisa diterapkan sebagai draft baru |

### Backlog: AI pembuat LP (disetujui 2026-10-17, belum dikerjakan)

| Urutan | Fitur | Catatan |
|---|---|---|
| B1 | **Prompt → LP.** User menulis brief, AI (9router `cx/gpt-6-astra`) menyusun draft halaman dari block yang ada, memilih gambar dari library brand (model membaca gambar) | Hasil selalu draft, tidak langsung live |
| B2 | **Banner AI dari foto asli.** Edit gambar lewat Responses API + alat `image_generation` (mode edit) di 9router/Codex, tanpa biaya per gambar (kuota langganan ChatGPT). Batas harian per brand. Cadangan: banner dari template (foto + teks) yang 100% akurat | Endpoint `/images/generations` dengan gambar referensi DILARANG: hasil tes mengabaikan referensi dan memunculkan merek lain. `cx/gpt-image-1` tidak didukung lewat Codex |
| B3 | **Import produk dari link Shopee.** Nama, harga, foto masuk ke library dan grid produk lewat browser otomatis | Shopee memakai anti-bot, harus ada cadangan upload manual |
| B4 | **Koneksi Instagram resmi** (Instagram Graph API, akun bisnis yang terhubung ke Meta Scail) untuk menarik foto feed | Scraping IG tidak dipakai |

Backlog lain: mode domain CNAME (perlu kartu untuk Cloudflare for SaaS), R2, goal "halaman terima kasih dilihat", template per industri, Page Flow kanvas.

---

## 12. Rencana pilot

| Brand | Halaman | Template | Catatan migrasi |
|---|---|---|---|
| Niera Studio | Bio IG (`nierastudio.id` saat ini) | Bio IG | Event saat ini: AddToWishlist, AddToCart, Lead, ViewContent. Dicocokkan 1:1 |
| Niera Studio | Order (`nierastudio.id/order-niera` saat ini) | Katalog Produk | 6 produk, tombol Shopee short link. Event AddToWishlist. Slug tetap `order-niera` |
| Rijau Snack | Sales page (baru) | Sales Page Promo | Struktur sederhana dulu, referensi Oelek/Kraux |

Langkah migrasi Niera:
1. Bangun ulang halaman di `niera.scail.id` dan uji paralel dengan iklan kecil.
2. Bandingkan event di Events Manager dan analytics internal selama 3–7 hari.
3. Hubungkan `nierastudio.id` (opsi NS, karena domain utama dipakai). Cek MX/email sebelum ganti NS.
4. Path dipertahankan persis sama (`/` untuk bio, `/order-niera` untuk order), jadi link di iklan yang sedang jalan dan bio IG tidak perlu diganti.

---

## 13. Risiko dan mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Puck 0.x breaking change | Editor rusak saat upgrade | Kunci versi exact, upgrade hanya lewat branch + E2E editor |
| Bug Puck di richtext & slot nested | Data hilang / drag error | Batasi nesting 1 level, richtext minimal, sanitasi HTML |
| Email brand putus saat ganti NS | Client kehilangan email | Review record impor wajib + konfirmasi Owner sebelum instruksi NS tampil |
| Reputasi `scail.id` tercemar LP brand bermasalah | Iklan/website Scail ikut terdampak | Dorong brand memakai domain sendiri (Fase 2). Super Admin bisa unpublish cepat |
| Pixel diblokir browser | Data Meta kurang | Tracker internal first-party + CAPI (Fase 3) |
| Kode kustom berisi script rusak atau berbahaya | Halaman brand error, atau script dipakai untuk menyerang dashboard | Kode kustom hanya jalan di halaman publik (tidak di editor/preview), dashboard di host terpisah dengan cookie `__Host-`, perubahan kode kustom dicatat di audit log |
| Base code Meta/TikTok ditempel di kode kustom | PageView tercatat ganda di semua pixel | Pindai saat simpan, tolak base code Meta/TikTok dan tawarkan pindah ke Pixel terstruktur (§4.4b) |
| Email notifikasi masuk spam | Lead terlambat di-follow up | SPF, DKIM, DMARC untuk `scail.id`, pengirim tetap, isi email sederhana tanpa lampiran |
| VPS dipakai bersama | Lonjakan traffic iklan membebani app lain | HTML dan gambar disajikan dari cache Cloudflare/R2, endpoint `/_e` ringan dan di-batch |
| Event table membengkak | DB lambat | Partisi bulanan, rollup, retensi 13 bulan |
| Cloudflare for SaaS + tunnel belum teruji | Fase 2 tertunda | Spike teknis di awal Fase 2 |

---

## 14. Keputusan yang sudah diambil

| Topik | Keputusan |
|---|---|
| Akun brand | Satu akun per brand, dibuat Super Admin. Brand tidak bisa menambah akun |
| Notifikasi lead | Email via Resend dari `notifikasi@scail.id` (Fase 2). Form dan lead inbox tetap fitur cadangan |
| Path migrasi | Path lama dipertahankan (`/order-niera`) agar iklan berjalan tidak putus |
| Pixel | Saat ini hanya Meta. Meta dan TikTok mendukung banyak Pixel ID per brand. Kode kustom bisa lebih dari satu (tombol +), untuk platform selain Meta/TikTok |
| SEO | Halaman boleh diindeks secara default, `noindex` opsional per halaman |
| Domain | Satu domain per brand (domain utama atau subdomain), mode nameserver. Mode CNAME (Cloudflare for SaaS) sudah dibangun tapi masuk backlog karena aktivasinya meminta metode pembayaran |
| Storage | Gambar disimpan di disk VPS dan di-cache Cloudflare. R2 belum dipakai (tanpa biaya, tanpa kartu) |
| Heatmap | Dibangun sendiri: data klik, scroll, rage/dead click dikumpulkan sejak Fase 3, overlay di editor Fase 4. Clarity tetap opsional |

## 15. Pertanyaan terbuka

Belum ada.

---

## 16. v1.3 Fitur konversi (2026-11-03)

Dari riset testimoni Scalev, OrderOnline, Taroo, Unbounce, Leadpages, dan page builder Shopify. Checkout/COD dan CS rotator belum termasuk.

| Fitur | Isi | Catatan |
|---|---|---|
| Block **Testimoni** | Kartu nama, keterangan, bintang, foto/screenshot. Tampilan tumpuk, geser, atau 2 kolom | HTML biasa, tanpa JS |
| Block **FAQ** | `<details>` per pertanyaan, gaya garis atau kartu | Tanpa JS |
| Block **Notifikasi pembeli** + menu **Lead → Data pembeli** | Pembeli asli dari import Shopee/TikTok (.xlsx/.csv, kolom ditebak otomatis), input manual, opsional lead form LP. Runtime ambil `/lpb-sp`, tampilkan satu per satu | Hanya nama, kota, produk, waktu disimpan. Nama disamarkan di server ("Rina S."). Waktu tampil sesuai waktu order asli (keputusan: data pembeli harus asli, tidak dikarang) |
| **Anti spam form** (Pengaturan) | Batas per nomor/jam (default 1), per jaringan/jam (default 10, longgar karena CGNAT operator), minimal detik isi (3), minimal huruf nama (2), daftar blokir nomor + pengirim (HMAC IP, IP asli tidak disimpan) | Lead ditahan masuk status **Ditahan** (SUSPECT): tidak email, webhook, CAPI, pixel browser. Tombol Loloskan / Blokir pengirim di detail lead. Honeypot tetap SPAM diam-diam |
| **Form 2 langkah** | Setting di block Form lead. Langkah 1 disimpan sebagai lead **Belum selesai** (PARTIAL) saat Lanjut; submit akhir melengkapi lead yang sama (token HMAC) | Tanpa JS semua isian tampil sekaligus |
| **Webhook** (Pengaturan) | Maks 3 per brand. Event `lead.created`, opsional `lead.partial`. JSON + header `X-Scail-Signature: t=..,v1=HMAC-SHA256(secret, "t.body")`. Retry 0/10/60 dtk, log 50 terakhir. Panduan Google Sheets (Apps Script) | Hanya https publik; IP privat/CGNAT ditolak saat cek URL dan saat DNS lookup (anti DNS rebinding). Redirect tidak diikuti, 3xx dianggap terkirim (Apps Script) |
| **Cek kecepatan** (editor) | Pemeriksaan isi: gambar teratas belum "muat langsung", terlalu banyak gambar/video, pixel > 3, script di head | Bukan pengukuran |
| **Tes PageSpeed** (Analytics halaman → Kecepatan) | Google PSI mobile untuk live, atau draft lewat link bertanda tangan 15 menit `/__lpb-speed/<token>` di host brand. Maks 30 tes/brand/hari | Butuh `PAGESPEED_API_KEY` di .env (tanpa key, kuota anonim Google selalu penuh) |
| **Kecepatan pengunjung asli** | Runtime kirim LCP, INP, CLS, FCP, TTFB (event `vital`) saat halaman ditutup. Dashboard p75 HP vs desktop | Definisi sama dengan Web Vitals Google |

Skema: `LeadStatus` + PARTIAL, SUSPECT; `Lead.flagReason`, `Lead.ipHash`; `Brand.leadGuard` (JSON); model `Webhook`, `WebhookDelivery`, `BuyerProof`, `SpeedTest`.
