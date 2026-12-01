# PRD: Order WA (tracking klik WhatsApp sampai purchase)

Versi 0.2 · 2026-12-01 · status: Fase 0 selesai (cara A lolos di Android, iPhone, WA Web; cara B gagal di iPhone, tidak dipakai), Fase 1 + 2 live (laporan, ekspor, webhook order.paid, link CS dengan PIN)

## 1. Overview

### 1.1 Ringkasan
Banyak brand Scail menjual lewat landing page yang tombolnya membuka chat WhatsApp. Order terjadi di chat dan dicatat manual oleh CS, jadi Meta hanya melihat klik ("Lead"/"Contact"), tidak pernah melihat pembelian. Order WA mencatat setiap klik WA dari LP, memberi CS satu layar untuk menandai order yang terbayar, lalu mengirim event `Purchase` dengan nilai rupiah ke Meta lewat Conversions API. Hasilnya: ROAS di Ads Manager menghitung order dari WA, dan kampanye bisa dioptimasi ke pembelian.

### 1.2 Pengguna
| Peran | Kebutuhan |
|---|---|
| CS brand | Menandai order terbayar secepat mungkin dari HP, tanpa mengetik banyak |
| Pemilik brand / Scail | Melihat klik WA, order, omzet, dan ROAS per kampanye |
| Advertiser Scail | Kampanye Sales dengan event Purchase yang benar |

### 1.3 Tujuan
- Setiap order WA dari iklan yang mengarah ke LP sampai ke Meta sebagai `Purchase` dengan nilai.
- Pembeli tidak melihat kode apa pun di pesan WA (keputusan: kode yang terlihat menurunkan minat beli).
- CS butuh kurang dari 20 detik per order.

### 1.4 Bukan tujuan (v1)
- Iklan Click-to-WhatsApp (langsung ke chat tanpa LP). Itu butuh WhatsApp Business Platform dan `ctwa_clid`; dibahas di §13.
- Inbox chat WhatsApp di LP builder.
- Manajemen stok, ongkir, resi.

### 1.5 Ukuran keberhasilan
- ≥ 70% order WA tercocokkan ke klik (kode tak terlihat atau waktu).
- Event Purchase terlihat di Events Manager dengan Event Match Quality ≥ 6.
- Selisih omzet di laporan LP builder vs catatan CS < 5%.

## 2. Problem Statement

- Tombol WA hanya memicu event klik. Pembelian terjadi di WhatsApp, di luar jangkauan pixel, sehingga Meta mengoptimasi ke orang yang suka klik, bukan yang membeli.
- Kode order yang terlihat di pesan ("Kode: FLS-7K2Q") membuat chat terasa seperti formulir dan dikhawatirkan menurunkan minat beli.
- Link `wa.me` hanya membawa teks. WhatsApp tidak meneruskan data tambahan, jadi dari chat yang masuk tidak bisa diketahui klik mana asalnya, kecuali informasinya ada di teks itu sendiri.

## 3. Requirements

### 3.1 Functional requirements
| ID | Requirement |
|---|---|
| FR-1 | Saat tombol WA di LP diklik, runtime membuat kode acak 8 karakter, menyandikannya sebagai karakter Unicode tanpa lebar di ujung pesan WA, dan mengirim data klik ke server sebelum pindah ke WhatsApp. |
| FR-2 | Server menyimpan klik: kode, halaman, block, waktu, fbp, fbc (dari cookie `_fbc` atau `fbclid`), eventId klik, UTM, perangkat, IP dan user agent (terenkripsi, dihapus setelah 8 hari). |
| FR-3 | Menu **Order WA** per workspace. CS menempel pesan pertama pembeli; sistem membaca kode tak terlihat dan menampilkan klik yang cocok (kampanye, iklan, halaman, waktu). |
| FR-4 | Jika kode tidak ada (pesan diketik ulang, dihapus, atau WA membuang karakternya), CS memilih dari daftar klik WA di sekitar jam chat masuk (±30 menit), atau memilih "tanpa klik". |
| FR-5 | Form order: nomor WA pembeli (wajib), nama (opsional), kota (opsional), nilai order Rp (wajib), produk (opsional, teks bebas), tanggal bayar (default sekarang). |
| FR-6 | "Tandai terbayar" mengirim event `Purchase` ke semua pixel halaman yang punya token CAPI: value + IDR, event_time = tanggal bayar, fbc/fbp/IP/UA dari klik (jika ada), nomor HP, nama, dan kota pembeli di-hash SHA-256. |
| FR-7 | Event Purchase hanya dikirim jika tanggal bayar ≤ 7 hari dari sekarang (batas Meta). Order lebih lama tetap tersimpan, status CAPI "dilewati". |
| FR-8 | Order bisa diedit (nilai, produk) dan dibatalkan. Event yang sudah terkirim tidak bisa ditarik; pembatalan tercatat di laporan. Edit nilai tidak mengirim ulang event (hindari dobel). |
| FR-9 | Status CAPI per order: terkirim / gagal (dengan pesan error Meta) / dilewati. Tombol "Kirim ulang" untuk yang gagal, memakai eventId yang sama (Meta mendeduplikasi). |
| FR-10 | Laporan: per halaman dan per UTM campaign/content: klik WA, order, omzet, konversi klik→order, rata-rata nilai order. Rentang tanggal seperti analytics. |
| FR-11 | Opsional per workspace: order terbayar otomatis masuk **Data pembeli** (notifikasi "baru beli") sebagai sumber WhatsApp. |
| FR-12 | Setelan per tombol WA: Order WA aktif/nonaktif (default aktif bila workspace punya token CAPI). |
| FR-13 | Ekspor order ke Excel/CSV. Webhook `order.paid` (memakai sistem webhook yang ada). |

### 3.2 Non-functional requirements
| ID | Requirement |
|---|---|
| NFR-1 | Klik ke WhatsApp tidak boleh tertunda lebih dari 300 ms (pakai `sendBeacon`, seperti tracker sekarang). |
| NFR-2 | IP dan user agent disimpan terenkripsi (AES-GCM, `SECRET_KEY`) dan dihapus otomatis 8 hari setelah klik. Nomor HP pembeli disimpan (dibutuhkan CS), dikirim ke Meta hanya dalam bentuk hash. |
| NFR-3 | Endpoint klik publik: rate limit per IP dan per halaman, payload ≤ 2 KB, hanya untuk halaman PUBLISHED milik host tersebut. |
| NFR-4 | Halaman Order WA nyaman di HP (CS bekerja dari HP): satu kolom, tombol ≥ 44 px. |
| NFR-5 | Kode 8 karakter base32 (40 bit), unik per workspace; tabrakan diabaikan (klik kedua tidak disimpan). |

### 3.3 Batasan
- Karakter tanpa lebar bisa hilang bila pembeli mengetik ulang pesan, atau bila aplikasi WA tertentu membuangnya. **Wajib diuji di HP nyata (Android + iPhone, WA biasa + WA Business, WhatsApp Web) sebelum dianggap andal.** Jalur cadangan (waktu + nomor HP) selalu ada.
- Atribusi Meta: klik iklan → purchase maksimal 7 hari (jendela default). Order yang ditutup lebih lama tidak dihitung ke iklan.
- Tanpa token CAPI di workspace, fitur hanya mencatat (laporan internal), tidak mengirim ke Meta.

## 4. Core Features

### 4.1 Kode tak terlihat
- Kode 8 karakter base32 → 40 bit. Setiap bit ditulis sebagai U+200B (0) atau U+200C (1), diapit penanda U+2060 di awal dan akhir. Total 42 karakter tak terlihat, ditaruh di ujung pesan WA.
- Dekoder menerima teks apa pun (pesan ditempel CS), mencari pola penanda, membaca 40 bit, dan mengabaikan sisa teks.
- Pembeli melihat pesan normal. Jika pembeli menambah teks, kode tetap ada selama bagian akhir tidak dihapus.

### 4.2 Pencocokan klik
Urutan: (1) kode dari pesan tempelan → cocok pasti; (2) daftar klik di sekitar jam chat (CS memilih); (3) tanpa klik. Metode tersimpan di order (`CODE`, `TIME`, `NONE`) dan tampil di laporan.

### 4.3 Kirim Purchase
- `event_name: Purchase`, `event_id: wo_<orderId>`, `action_source: website`, `event_source_url`: URL LP saat klik.
- `user_data`: `fbc`, `fbp`, `client_ip_address`, `client_user_agent`, `external_id` (visitorId), `ph`, `fn`, `ct`, `country: id` (semua PII di-hash).
- `custom_data`: `value`, `currency: IDR`, `content_name` (produk), `order_id`.
- Diuji dengan Test Event Code workspace sebelum dipakai produksi. Pilihan `action_source` (website vs chat) dikonfirmasi di Test Events: yang dipakai adalah yang memberi atribusi ke iklan web.

### 4.4 Layar Order WA
- Kotak besar "Tempel pesan pertama pembeli". Begitu ditempel: kartu klik yang cocok (kampanye, iklan/UTM content, halaman, jam klik).
- Kolom nomor WA pembeli + nilai + produk, tombol **Tandai terbayar**.
- Daftar order hari ini dengan status CAPI. Filter tanggal, cari nomor.

### 4.5 Laporan
Tab di Analytics brand: klik WA → order → omzet per kampanye/iklan/halaman, plus order "tanpa klik".

## 5. User Flow

1. Pengunjung datang dari iklan Meta ke LP, klik "Pesan via WhatsApp". WhatsApp terbuka dengan pesan siap kirim (berisi kode tak terlihat). Server mencatat klik.
2. Pembeli mengirim pesan, chat dengan CS, membayar.
3. CS membuka LP builder → Order WA, menyalin pesan pertama pembeli dari WhatsApp, menempelnya. Klik yang cocok muncul.
4. CS mengisi nomor WA (bisa ditempel dari chat), nilai, produk, klik **Tandai terbayar**.
5. Server mengirim Purchase ke Meta, status "terkirim" tampil di daftar.
6. Pemilik melihat omzet per kampanye di laporan; Ads Manager menampilkan Purchase dan ROAS.

Jalur cadangan langkah 3: kode tidak terbaca → CS memilih klik dari daftar jam yang sama, atau "tanpa klik".

## 6. Architecture

- **Runtime (`public/lpb/runtime.js`)**: pada klik tombol aksi WhatsApp dengan Order WA aktif, membuat kode, menambahkan karakter tak terlihat ke parameter `text`, mengirim `sendBeacon('/lpb-wa', …)`, lalu lanjut ke `wa.me` (alur 300 ms yang sudah ada).
- **Host brand `/lpb-wa`** (route site-render, POST): validasi, rate limit, simpan `WaClick` (IP/UA terenkripsi).
- **Dashboard `/app/b/[slug]/orders`**: layar Order WA + daftar order; server actions `decodeWaCodeAction`, `createWaOrderAction`, `resendOrderCapiAction`, `cancelWaOrderAction`.
- **`src/lib/wa-orders.ts`**: encode/decode kode, pencarian klik, kirim Purchase lewat `sendCapi` yang ada (ditambah field fn/ct/order_id dan event_time custom).
- **Maintenance harian**: hapus IP/UA klik berumur > 8 hari, hapus klik tanpa order berumur > 90 hari.
- **Laporan**: query Prisma ke `WaClick`/`WaOrder` (bukan `analytics.events`).

## 7. Sequence Diagrams

### 7.1 Klik WA di LP
```mermaid
sequenceDiagram
  actor V as Pengunjung
  participant R as runtime.js (LP)
  participant S as LP builder /lpb-wa
  participant DB as Postgres
  participant WA as WhatsApp
  V->>R: klik "Pesan via WhatsApp"
  R->>R: buat kode 8 char, sandikan ke karakter tak terlihat
  R-->>S: sendBeacon {page, block, code, eventId, fbp, fbc, utm}
  R->>WA: buka wa.me/<nomor>?text=pesan+kode tak terlihat (≤300 ms)
  S->>S: cek halaman PUBLISHED milik host, rate limit
  S->>DB: insert WaClick (IP/UA terenkripsi)
  Note over S,DB: kode dobel → abaikan
```

### 7.2 CS menandai order terbayar
```mermaid
sequenceDiagram
  actor CS
  participant UI as Order WA (dashboard)
  participant A as server action
  participant DB as Postgres
  participant M as Meta CAPI
  CS->>UI: tempel pesan pertama pembeli
  UI->>A: decodeWaCode(teks)
  A->>DB: cari WaClick (brand, kode)
  alt kode cocok
    A-->>UI: kartu klik (kampanye, halaman, jam)
  else tidak ada kode
    A-->>UI: daftar klik sekitar jam chat
    CS->>UI: pilih klik / "tanpa klik"
  end
  CS->>UI: nomor WA, nilai, produk → Tandai terbayar
  UI->>A: createWaOrder
  A->>DB: insert WaOrder (status PAID, capi PENDING)
  alt token CAPI ada & ≤ 7 hari
    A->>M: Purchase (value, fbc/fbp/ip/ua, ph/fn/ct hash)
    alt sukses
      M-->>A: events_received
      A->>DB: capi SENT
    else gagal
      M-->>A: error
      A->>DB: capi FAILED + pesan
    end
  else
    A->>DB: capi SKIPPED (alasan)
  end
  A-->>UI: status order
```

### 7.3 Kirim ulang dan batal
```mermaid
sequenceDiagram
  actor CS
  participant A as server action
  participant M as Meta CAPI
  CS->>A: Kirim ulang (order FAILED)
  A->>M: Purchase, event_id sama (wo_<id>)
  M-->>A: diterima (Meta dedup bila sudah pernah masuk)
  CS->>A: Batalkan order
  A->>A: status CANCELLED, tidak mengirim apa pun ke Meta
  Note over A: event yang sudah terkirim tidak bisa ditarik; laporan memisahkan order batal
```

## 8. Database Schema

```mermaid
erDiagram
  Brand ||--o{ WaClick : has
  Brand ||--o{ WaOrder : has
  Page ||--o{ WaClick : "clicked on"
  WaClick ||--o| WaOrder : "matched to"
  User ||--o{ WaOrder : "created by"

  WaClick {
    string id PK
    string brandId FK
    string pageId FK
    string blockId
    string code "8 char base32, unique per brand"
    string eventId "pixel event id of the click"
    string visitorId
    string fbp
    string fbc
    string ipEnc "AES-GCM, null after 8 days"
    string uaEnc "AES-GCM, null after 8 days"
    json utm "source, medium, campaign, content, term"
    string device
    string url
    datetime createdAt
  }
  WaOrder {
    string id PK
    string brandId FK
    string clickId FK "nullable"
    enum matchMethod "CODE | TIME | NONE"
    string buyerPhone "62..."
    string buyerName
    string buyerCity
    int value "rupiah"
    string items
    enum status "PAID | CANCELLED"
    datetime paidAt
    enum capiStatus "PENDING | SENT | FAILED | SKIPPED"
    string capiError
    string createdById FK
    datetime createdAt
    datetime updatedAt
  }
```

Index: `WaClick (brandId, code)` unique, `WaClick (brandId, createdAt)`, `WaOrder (brandId, paidAt)`, `WaOrder (clickId)`. Setelan workspace: `Brand.orderWa` (JSON: aktif, masukkan ke Data pembeli).

## 9. Tech Stack

Tetap stack LP builder: Next.js 16.4.6, Prisma 7 + Postgres (:5436), runtime vanilla JS, Meta Graph API CAPI (sudah dipakai `src/lib/capi.ts`), AES-GCM `src/lib/crypto.ts`, ExcelJS untuk ekspor. Tanpa dependensi baru.

## 10. API Routes

| Route | Metode | Keterangan |
|---|---|---|
| `/lpb-wa` (host brand) | POST | Catat klik WA. Body ≤ 2 KB: `{p, b, code, eid, vid, fbp, fbc, url, utm}`. 204 / 400 / 404 / 429. |
| `/app/b/[slug]/orders` | page | Layar Order WA + daftar order |
| `/app/b/[slug]/analytics?tab=wa` | page | Laporan klik → order → omzet |
| server action `decodeWaCodeAction(brandId, text)` | — | → klik cocok atau null |
| server action `listClicksAroundAction(brandId, time)` | — | klik ±30 menit |
| server action `createWaOrderAction(brandId, input)` | — | simpan + kirim Purchase |
| server action `resendOrderCapiAction(orderId)` | — | kirim ulang (event_id sama) |
| server action `cancelWaOrderAction(orderId)` | — | batal |
| `/api/brands/[brandId]/orders/export` | GET | Excel/CSV |

## 11. Fase

| Fase | Isi | Selesai bila |
|---|---|---|
| 0. Uji kode tak terlihat | Halaman uji kecil + dekoder; tes di Android/iPhone, WA/WA Business, WA Web, salin dari HP dan dari Web | Kode terbaca utuh di semua kombinasi, atau diputuskan jalur waktu saja |
| 1. Klik + layar Order WA | Tabel, `/lpb-wa`, runtime, layar CS, daftar order, kirim Purchase, Test Events | Order uji Momsy muncul sebagai Purchase dengan nilai di Test Events |
| 2. Laporan + ekspor | Laporan per kampanye, ekspor, webhook `order.paid`, opsi Data pembeli | Omzet per kampanye cocok dengan catatan CS |
| 3. Pilot | Momsy Folasy dengan token CAPI, 1-2 minggu | ≥ 70% order tercocokkan, EMQ ≥ 6 |

## 12. Risiko

| Risiko | Mitigasi |
|---|---|
| WA membuang karakter tak terlihat | Fase 0 menguji dulu; jalur waktu + nomor HP selalu tersedia |
| CS lupa menandai order | Daftar klik hari ini tanpa order + pengingat di dashboard; laporan "klik tanpa order" |
| Nilai salah ketik (Rp 1.500.000 vs 150.000) | Format ribuan otomatis, konfirmasi bila nilai > 10× rata-rata |
| Event dobel | event_id tetap per order; edit nilai tidak mengirim ulang |
| Data pribadi | IP/UA terenkripsi dan dihapus 8 hari; nomor HP hanya di-hash ke Meta; akses per workspace |

## 13. Di luar v1: iklan Click-to-WhatsApp

Butuh WhatsApp Business Platform (Cloud API atau BSP) untuk menangkap `ctwa_clid` dari pesan pertama, lalu Purchase dikirim dengan `action_source: business_messaging`, `messaging_channel: whatsapp`. Jalur termudah: BSP yang sudah punya integrasi CAPI WhatsApp. Bila nanti nomor brand sudah lewat Cloud API, Order WA bisa menerima `ctwa_clid` dan waktu chat langsung dari webhook, sehingga pencocokan otomatis tanpa tempel pesan.

## 14. Keputusan

- Kode yang terlihat tidak dipakai (menurunkan minat beli). Kode tak terlihat + cadangan waktu/nomor HP.
- Purchase dikirim saat CS menandai terbayar, bukan saat chat masuk.
- Order lewat 7 hari tetap dicatat, tidak dikirim ke Meta.
