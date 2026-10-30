"use client";

// Puck editor configuration: fields + defaults per block. Renders delegate to
// the shared block functions in registry.tsx.
import type { Config, Fields } from "@puckeditor/core";
import type { RenderCtx } from "./components";
import { DEFAULT_ACTION } from "./action";
import { BLOCK_DEFAULTS, buttonItemDefault, productDefault } from "./defaults";
import { actionField, colorField, imageField } from "./fields";
import { ICON_OPTIONS } from "./icons";
import { BLOCK_RENDERS } from "./registry";
import { DEFAULT_ROOT, FONTS, RootFrame, type RootProps } from "./root";

/* eslint-disable @typescript-eslint/no-explicit-any */

const opt = (value: string | number, label: string) => ({ value, label });
const align = { type: "radio" as const, label: "Perataan", options: [opt("left", "Kiri"), opt("center", "Tengah"), opt("right", "Kanan")] };

const spacingFields = {
  padY: { type: "number" as const, label: "Jarak atas-bawah (px)", min: 0, max: 200 },
  padX: { type: "number" as const, label: "Jarak kiri-kanan (px)", min: 0, max: 100 },
  bg: colorField("Warna latar block"),
};

const anchorField = { anchor: { type: "text" as const, label: "ID anchor (untuk scroll)", placeholder: "opsional, mis. promo" } };

const buttonStyleFields = {
  label: { type: "text" as const, label: "Teks tombol" },
  subLabel: { type: "text" as const, label: "Teks kecil di bawah", placeholder: "mis. Bisa COD & Gratis Ongkir" },
  icon: { type: "select" as const, label: "Ikon", options: ICON_OPTIONS },
  iconStyle: {
    type: "radio" as const,
    label: "Warna logo (untuk ikon Logo …)",
    options: [opt("auto", "Otomatis"), opt("color", "Warna asli"), opt("white", "Putih")],
  },
  iconImage: imageField("Ikon gambar sendiri (opsional)"),
  bgColor: colorField("Warna tombol"),
  textColor: colorField("Warna teks"),
  borderColor: colorField("Warna garis tepi (opsional)"),
  radius: { type: "number" as const, label: "Sudut melengkung (px)", min: 0, max: 60 },
  size: { type: "radio" as const, label: "Ukuran", options: [opt("sm", "Kecil"), opt("md", "Sedang"), opt("lg", "Besar")] },
  fullWidth: { type: "radio" as const, label: "Lebar", options: [opt(true as any, "Penuh"), opt(false as any, "Menyesuaikan teks")] },
  pulse: { type: "radio" as const, label: "Animasi denyut", options: [opt(false as any, "Mati"), opt(true as any, "Nyala")] },
  shadow: { type: "radio" as const, label: "Bayangan", options: [opt(false as any, "Mati"), opt(true as any, "Nyala")] },
};

function ctxOf(props: any): RenderCtx {
  return { isEditing: !!props.puck?.isEditing, defaultWa: props.puck?.metadata?.defaultWa ?? null };
}

function block(type: string) {
  const Render = (props: any) => <>{BLOCK_RENDERS[type](props, ctxOf(props))}</>;
  Render.displayName = `Block(${type})`;
  return Render;
}

export const puckConfig: Config = {
  categories: {
    media: { title: "Gambar & Video", components: ["Image", "Gallery", "Video", "LogoStrip"] },
    buttons: { title: "Tombol & form", components: ["Button", "ButtonStack", "StickyCta", "LeadForm"] },
    products: { title: "Produk", components: ["ProductGrid"] },
    text: { title: "Teks", components: ["Heading", "Text", "Countdown"] },
    layout: { title: "Tata letak", components: ["Section", "Spacer"] },
  },
  root: {
    fields: {
      title: { type: "text", label: "Judul halaman (SEO & tab browser)" },
      description: { type: "textarea", label: "Deskripsi (SEO & preview share)" },
      ogImage: imageField("Gambar preview share (OG)"),
      favicon: imageField("Favicon (ikon tab browser, persegi)"),
      font: { type: "select", label: "Font", options: Object.entries(FONTS).map(([v, f]) => opt(v, f.label)) },
      textColor: colorField("Warna teks"),
      pageBg: colorField("Warna latar halaman"),
      pageBgImage: imageField("Gambar latar halaman (opsional)"),
      wrapBg: colorField("Warna latar konten (opsional)"),
      maxWidth: { type: "radio", label: "Lebar konten", options: [opt("480", "HP (480)"), opt("640", "Sedang (640)"), opt("960", "Lebar (960)")] },
    } as Fields<RootProps>,
    defaultProps: DEFAULT_ROOT,
    render: ({ children, ...props }: any) => <RootFrame props={props}>{children}</RootFrame>,
  },
  components: {
    Image: {
      label: "Gambar / Banner",
      fields: {
        image: imageField("Gambar"),
        alt: { type: "text", label: "Teks alternatif (alt)" },
        radius: { type: "number", label: "Sudut melengkung (px)", min: 0, max: 60 },
        clickable: { type: "radio", label: "Bisa diklik", options: [opt(false as any, "Tidak"), opt(true as any, "Ya")] },
        action: actionField("Aksi saat gambar diklik"),
        eager: { type: "radio", label: "Muat langsung (gambar paling atas)", options: [opt(false as any, "Tidak"), opt(true as any, "Ya")] },
        ...spacingFields,
        ...anchorField,
      },
      resolveFields: (data, { fields }) => {
        if (data.props.clickable) return fields;
        const rest = { ...(fields as any) };
        delete rest.action;
        return rest;
      },
      defaultProps: BLOCK_DEFAULTS.Image,
      render: block("Image"),
    },
    Button: {
      label: "Tombol",
      fields: { ...buttonStyleFields, action: actionField(), ...spacingFields, ...anchorField },
      defaultProps: BLOCK_DEFAULTS.Button,
      render: block("Button"),
    },
    ButtonStack: {
      label: "Tumpukan tombol (bio)",
      fields: {
        buttons: {
          type: "array",
          label: "Tombol",
          arrayFields: { ...buttonStyleFields, action: actionField() },
          defaultItemProps: buttonItemDefault,
          getItemSummary: (item: any) => item.label || "Tombol",
        },
        gap: { type: "number", label: "Jarak antar tombol (px)", min: 0, max: 48 },
        ...spacingFields,
        ...anchorField,
      },
      defaultProps: BLOCK_DEFAULTS.ButtonStack,
      render: block("ButtonStack"),
    },
    ProductGrid: {
      label: "Grid produk",
      fields: {
        products: {
          type: "array",
          label: "Produk",
          arrayFields: {
            image: imageField("Foto produk"),
            name: { type: "text", label: "Nama produk" },
            price: { type: "text", label: "Harga", placeholder: "Rp 189.000" },
            strikePrice: { type: "text", label: "Harga coret (opsional)" },
            badge: { type: "text", label: "Badge (opsional)", placeholder: "mis. Best Seller" },
            buttonLabel: { type: "text", label: "Teks tombol (kosong = default)" },
            action: actionField("Aksi tombol produk"),
          },
          defaultItemProps: productDefault,
          getItemSummary: (item: any) => item.name || "Produk",
        },
        // A select, not a radio: grids saved before this option show "Tidak" without being rewritten.
        imageClickable: {
          type: "select",
          label: "Foto produk bisa diklik (ikut link & event tombolnya)",
          options: [opt(false as any, "Tidak"), opt(true as any, "Ya")],
        },
        columns: { type: "radio", label: "Kolom", options: [opt(1, "1"), opt(2, "2")] },
        // A select, so grids saved before this option read as "Rata kiri" without being rewritten.
        oddLast: {
          type: "select",
          label: "Produk terakhir kalau jumlahnya ganjil",
          options: [opt("left", "Rata kiri (kanan kosong)"), opt("center", "Di tengah"), opt("full", "Lebar penuh")],
        },
        gap: { type: "number", label: "Jarak antar produk (px)", min: 0, max: 48 },
        cardRadius: { type: "number", label: "Sudut foto (px)", min: 0, max: 40 },
        // Selects, so grids saved before these options read as "Sedang" without being rewritten.
        nameSize: { type: "select", label: "Ukuran nama produk", options: [opt("m", "Sedang"), opt("s", "Kecil"), opt("l", "Besar")] },
        nameLines: {
          type: "select",
          label: "Nama panjang dipotong setelah",
          options: [opt("0", "Tidak dipotong"), opt("1", "1 baris"), opt("2", "2 baris"), opt("3", "3 baris")],
        },
        nameColor: colorField("Warna nama"),
        priceSize: { type: "select", label: "Ukuran harga", options: [opt("m", "Sedang"), opt("s", "Kecil"), opt("l", "Besar")] },
        priceColor: colorField("Warna harga"),
        badgeBg: colorField("Warna badge"),
        badgeColor: colorField("Warna teks badge"),
        button: { type: "object", label: "Gaya tombol (semua produk)", objectFields: buttonStyleFields },
        ...spacingFields,
        ...anchorField,
      },
      resolveFields: (data, { fields }) => {
        if (data.props.columns !== 1) return fields;
        const rest = { ...(fields as any) };
        delete rest.oddLast;
        return rest;
      },
      defaultProps: BLOCK_DEFAULTS.ProductGrid,
      render: block("ProductGrid"),
    },
    Heading: {
      label: "Judul",
      fields: {
        text: { type: "textarea", label: "Teks judul" },
        level: { type: "select", label: "Tingkat", options: [opt("h1", "H1 (judul utama)"), opt("h2", "H2"), opt("h3", "H3")] },
        align,
        size: { type: "number", label: "Ukuran huruf (px)", min: 12, max: 72 },
        weight: { type: "radio", label: "Ketebalan", options: [opt("500", "Sedang"), opt("700", "Tebal"), opt("800", "Sangat tebal")] },
        color: colorField("Warna"),
        ...spacingFields,
        ...anchorField,
      },
      defaultProps: BLOCK_DEFAULTS.Heading,
      render: block("Heading"),
    },
    Text: {
      label: "Paragraf",
      fields: {
        text: { type: "textarea", label: "Teks (baris kosong = paragraf baru, **tebal**)" },
        align,
        size: { type: "number", label: "Ukuran huruf (px)", min: 10, max: 40 },
        color: colorField("Warna"),
        ...spacingFields,
        ...anchorField,
      },
      defaultProps: BLOCK_DEFAULTS.Text,
      render: block("Text"),
    },
    Spacer: {
      label: "Spasi / garis",
      fields: {
        height: { type: "number", label: "Tinggi (px)", min: 4, max: 300 },
        line: { type: "radio", label: "Garis", options: [opt(false as any, "Tidak"), opt(true as any, "Ya")] },
        lineColor: colorField("Warna garis"),
        padX: { type: "number", label: "Jarak kiri-kanan (px)", min: 0, max: 100 },
        bg: colorField("Warna latar"),
      },
      defaultProps: BLOCK_DEFAULTS.Spacer,
      render: block("Spacer"),
    },
    Gallery: {
      label: "Galeri / Slider",
      fields: {
        mode: {
          type: "radio",
          label: "Gaya",
          options: [opt("carousel", "Geser (kartu berjajar)"), opt("slideshow", "Slideshow (satu-satu)")],
        },
        items: {
          type: "array",
          label: "Gambar",
          arrayFields: {
            image: imageField("Gambar"),
            alt: { type: "text", label: "Nama gambar (alt & label analytics)" },
            action: actionField("Aksi saat gambar diklik"),
          },
          defaultItemProps: { image: null, alt: "", action: { ...DEFAULT_ACTION, type: "none" } },
          getItemSummary: (item: any, i?: number) => item.alt || `Gambar ${(i ?? 0) + 1}`,
        },
        cardWidth: { type: "number", label: "Lebar kartu (% , 85 = kartu berikutnya terlihat)", min: 40, max: 100 },
        gap: { type: "number", label: "Jarak antar gambar (px)", min: 0, max: 40 },
        radius: { type: "number", label: "Sudut melengkung (px)", min: 0, max: 40 },
        autoplay: { type: "number", label: "Geser otomatis tiap … detik (0 = mati)", min: 0, max: 30 },
        dots: { type: "radio", label: "Titik penanda", options: [opt(true as any, "Tampil"), opt(false as any, "Sembunyi")] },
        dotColor: colorField("Warna titik"),
        ...spacingFields,
        ...anchorField,
      },
      resolveFields: (data, { fields }) => {
        const rest = { ...(fields as any) };
        // Each mode only shows the settings it uses.
        if (data.props.mode === "slideshow") delete rest.cardWidth;
        else delete rest.autoplay;
        if (!data.props.dots) delete rest.dotColor;
        return rest;
      },
      defaultProps: BLOCK_DEFAULTS.Gallery,
      render: block("Gallery"),
    },
    LogoStrip: {
      label: "Deretan logo",
      fields: {
        title: { type: "text", label: "Judul (opsional)", placeholder: "mis. Tersedia juga di" },
        titleColor: colorField("Warna judul"),
        logos: {
          type: "array",
          label: "Logo",
          arrayFields: { image: imageField("Logo"), alt: { type: "text", label: "Nama" }, url: { type: "text", label: "Link (opsional)" } },
          defaultItemProps: { image: null, alt: "", url: "" },
          getItemSummary: (item: any) => item.alt || "Logo",
        },
        columns: { type: "number", label: "Jumlah kolom", min: 2, max: 6 },
        gap: { type: "number", label: "Jarak (px)", min: 0, max: 40 },
        ...spacingFields,
        ...anchorField,
      },
      defaultProps: BLOCK_DEFAULTS.LogoStrip,
      render: block("LogoStrip"),
    },
    Video: {
      label: "Video",
      fields: {
        source: { type: "radio", label: "Sumber", options: [opt("youtube", "YouTube"), opt("mp4", "File MP4 (link)")] },
        youtubeUrl: { type: "text", label: "Link YouTube / Shorts" },
        mp4Url: { type: "text", label: "Link file MP4" },
        poster: imageField("Gambar sampul (MP4)"),
        ratio: { type: "select", label: "Rasio", options: [opt("16/9", "16:9 (landscape)"), opt("9/16", "9:16 (vertikal)"), opt("1/1", "1:1"), opt("4/5", "4:5")] },
        autoplayMuted: { type: "radio", label: "Putar otomatis tanpa suara", options: [opt(false as any, "Tidak"), opt(true as any, "Ya")] },
        ...spacingFields,
        ...anchorField,
      },
      resolveFields: (data, { fields }) => {
        const f = { ...(fields as any) };
        if (data.props.source === "youtube") {
          delete f.mp4Url;
          delete f.poster;
        } else {
          delete f.youtubeUrl;
        }
        return f;
      },
      defaultProps: BLOCK_DEFAULTS.Video,
      render: block("Video"),
    },
    Countdown: {
      label: "Hitung mundur",
      fields: {
        title: { type: "text", label: "Judul", placeholder: "Promo berakhir dalam" },
        endsAt: { type: "text", label: "Berakhir pada (YYYY-MM-DD HH:mm, WIB)", placeholder: "2026-10-31 23:59" },
        doneText: { type: "text", label: "Teks setelah selesai" },
        titleColor: colorField("Warna judul"),
        boxBg: colorField("Warna kotak angka"),
        numColor: colorField("Warna angka"),
        ...spacingFields,
        ...anchorField,
      },
      resolveData: (data) => {
        // Store as ISO with +07:00 so the runtime counts down in WIB.
        const raw = String(data.props.endsAt ?? "").trim();
        const m = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/);
        return m ? { ...data, props: { ...data.props, endsAt: `${m[1]}T${m[2]}:00+07:00` } } : data;
      },
      defaultProps: BLOCK_DEFAULTS.Countdown,
      render: block("Countdown"),
    },
    StickyCta: {
      label: "Tombol melayang (bawah layar)",
      fields: {
        ...buttonStyleFields,
        action: actionField(),
        showAfter: { type: "number", label: "Muncul setelah scroll (%)", min: 0, max: 90 },
        barBg: colorField("Warna latar bar"),
      },
      defaultProps: BLOCK_DEFAULTS.StickyCta,
      render: block("StickyCta"),
    },
    LeadForm: {
      label: "Form lead",
      fields: {
        title: { type: "text", label: "Judul" },
        subtitle: { type: "textarea", label: "Subjudul" },
        fields: {
          type: "array",
          label: "Isian form",
          arrayFields: {
            label: { type: "text", label: "Label" },
            key: { type: "text", label: "Kode isian (huruf kecil, mis. nama, wa, kota)" },
            type: {
              type: "select",
              label: "Jenis",
              options: [opt("text", "Teks"), opt("tel", "Nomor HP / WA"), opt("email", "Email"), opt("textarea", "Teks panjang"), opt("select", "Pilihan"), opt("city", "Kota")],
            },
            required: { type: "radio", label: "Wajib diisi", options: [opt(true as any, "Ya"), opt(false as any, "Tidak")] },
            placeholder: { type: "text", label: "Contoh isian (placeholder)" },
            options: { type: "text", label: "Pilihan (pisahkan koma, untuk jenis Pilihan)" },
          },
          defaultItemProps: { key: "", label: "Isian baru", type: "text", required: false, placeholder: "", options: "" },
          getItemSummary: (item: any) => item.label || "Isian",
          max: 10,
        },
        submitLabel: { type: "text", label: "Teks tombol kirim" },
        submitBg: colorField("Warna tombol"),
        submitColor: colorField("Warna teks tombol"),
        cardBg: colorField("Warna kartu form"),
        labelColor: colorField("Warna label"),
        radius: { type: "number", label: "Sudut melengkung (px)", min: 0, max: 30 },
        metaEvent: {
          type: "select",
          label: "Event pixel saat terkirim",
          options: [opt("Lead", "Lead"), opt("CompleteRegistration", "CompleteRegistration"), opt("Contact", "Contact"), opt("", "Tidak ada")],
        },
        after: {
          type: "radio",
          label: "Setelah terkirim",
          options: [opt("message", "Tampilkan pesan"), opt("redirect", "Buka halaman lain"), opt("whatsapp", "Lanjut chat WhatsApp")],
        },
        successMessage: { type: "textarea", label: "Pesan sukses" },
        redirectUrl: { type: "text", label: "Link halaman terima kasih" },
        waNumber: { type: "text", label: "Nomor WA tujuan (kosong = nomor brand)" },
        waTemplate: { type: "textarea", label: "Pesan WA ({nama}, {wa}, atau kode isian lain)" },
        ...spacingFields,
        ...anchorField,
      },
      resolveFields: (data, { fields }) => {
        const f = { ...(fields as any) };
        if (data.props.after !== "redirect") delete f.redirectUrl;
        if (data.props.after !== "whatsapp") {
          delete f.waNumber;
          delete f.waTemplate;
        }
        if (data.props.after === "redirect") delete f.successMessage;
        return f;
      },
      defaultProps: BLOCK_DEFAULTS.LeadForm,
      render: block("LeadForm"),
    },
    Section: {
      label: "Section (wadah)",
      fields: {
        content: { type: "slot", disallow: ["Section", "StickyCta"] },
        bgImage: imageField("Gambar latar (opsional)"),
        radius: { type: "number", label: "Sudut melengkung (px)", min: 0, max: 40 },
        ...spacingFields,
        ...anchorField,
      },
      defaultProps: BLOCK_DEFAULTS.Section,
      render: ({ content: Content, ...props }: any) => <>{BLOCK_RENDERS.Section(props, ctxOf(props), <Content />)}</>,
    },
  },
};

export const puckDictionary: Record<string, string> = {
  "header-publish": "Publish",
  "header-undo": "Urungkan",
  "header-redo": "Ulangi",
  "header-toggle-leftsidebar": "Tampilkan/sembunyikan panel kiri",
  "header-toggle-rightsidebar": "Tampilkan/sembunyikan panel kanan",
  "action-selectparent": "Pilih induk",
  "action-duplicate": "Duplikat",
  "action-delete": "Hapus",
  "label-page": "Halaman",
  "label-component": "Block",
  "outline-empty": "Belum ada block",
  "outline-header-title": "Struktur",
  "outline-header-collapseall": "Tutup semua",
  "outline-item-duplicate": "Duplikat",
  "outline-item-delete": "Hapus",
  "drawer-category-other": "Lainnya",
  "field-arrayitem-summary": "Item #{index}",
  "field-arrayitem-duplicate": "Duplikat",
  "field-arrayitem-delete": "Hapus",
  "viewport-switch": "Ganti ke tampilan {label}",
  "plugin-blocks": "Block",
  "plugin-outline": "Struktur",
  "plugin-fields": "Pengaturan",
  "plugin-components": "Block",
  "loader-loading": "memuat",
};
