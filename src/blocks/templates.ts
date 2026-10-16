// Starter templates (PRD §4.5), modelled on the reference pages: Niera bio and
// order pages, and the Oelek/Kraux promo sales page.
import { BLOCK_DEFAULTS, buttonItemDefault, productDefault, shopeeButton, wishlistAction } from "./defaults";
import { DEFAULT_ROOT } from "./root";

/* eslint-disable @typescript-eslint/no-explicit-any */
let n = 0;
function b(type: string, props: Record<string, any> = {}) {
  n += 1;
  return { type, props: { ...BLOCK_DEFAULTS[type], ...props, id: `${type}-tpl-${n}` } };
}

const shopee = (label = "Pesan via Shopee", sub = "Bisa COD & Gratis Ongkir") => ({ ...buttonItemDefault, label, subLabel: sub });

export const TEMPLATES = [
  {
    key: "bio",
    name: "Bio IG",
    objective: "BIO" as const,
    description: "Cover + tumpukan tombol ke Shopee, Tokopedia, TikTok, WhatsApp. Untuk link di bio Instagram.",
    sortOrder: 1,
    data: {
      root: { props: { ...DEFAULT_ROOT, pageBg: "#fdebe0", textColor: "#222222" } },
      content: [
        b("Image", { alt: "Cover brand", radius: 12, padY: 16, padX: 16, eager: true }),
        b("ButtonStack", {
          padY: 0,
          buttons: [
            { ...shopee(), radius: 14, size: "lg", shadow: true },
            { ...shopeeButton, label: "Pesan via Tokopedia", subLabel: "", icon: "tokopedia", bgColor: "#2fbf4f", radius: 14, size: "lg", action: wishlistAction },
            { ...shopeeButton, label: "TikTok Shop", subLabel: "", icon: "tiktok", bgColor: "#2b2b2b", radius: 14, size: "lg", action: wishlistAction },
            {
              ...shopeeButton,
              label: "Chat WhatsApp",
              subLabel: "",
              icon: "whatsapp",
              bgColor: "#25d366",
              radius: 14,
              size: "lg",
              action: { ...wishlistAction, type: "whatsapp", metaEvent: "Contact", waMessage: "Halo, saya klik dari Instagram" },
            },
          ],
        }),
        b("Spacer", { height: 24 }),
      ],
    },
  },
  {
    key: "catalog",
    name: "Katalog Produk",
    objective: "CATALOG" as const,
    description: "Banner, grid produk 2 kolom (foto, nama, harga, tombol), banner penutup, dan tombol besar.",
    sortOrder: 2,
    data: {
      root: { props: { ...DEFAULT_ROOT } },
      content: [
        b("Image", { alt: "Banner utama", eager: true }),
        b("ProductGrid", {
          products: [
            { ...productDefault, name: "Produk A", price: "Rp 245.000" },
            { ...productDefault, name: "Produk B", price: "Rp 189.000" },
            { ...productDefault, name: "Produk C", price: "Rp 227.500" },
            { ...productDefault, name: "Produk D", price: "Rp 211.000" },
          ],
        }),
        b("Image", { alt: "Banner penutup", padX: 16 }),
        b("Button", { ...shopee(), size: "lg", radius: 16, padY: 16 }),
      ],
    },
  },
  {
    key: "sales",
    name: "Sales Page Promo",
    objective: "SALES" as const,
    description: "Banner promo bergantian dengan tombol beli, best seller, garansi, dan tombol melayang.",
    sortOrder: 3,
    data: {
      root: { props: { ...DEFAULT_ROOT, pageBg: "#8b1a1a", wrapBg: "#ffffff" } },
      content: [
        b("Image", { alt: "Banner promo utama", eager: true }),
        b("Button", { ...shopee(), padY: 12, pulse: true }),
        b("Image", { alt: "Paket 1" }),
        b("Button", { ...shopee(), padY: 12 }),
        b("Image", { alt: "Paket 2" }),
        b("Button", { ...shopee(), padY: 12 }),
        b("Image", { alt: "Best seller" }),
        b("Image", { alt: "Garansi" }),
        b("StickyCta", { ...shopee("Pesan Sekarang di Shopee"), size: "lg" }),
      ],
    },
  },
  {
    key: "lead",
    name: "Form Lead",
    objective: "OTHER" as const,
    description: "Banner, poin keunggulan, dan form singkat (nama + WA) yang masuk ke inbox Lead.",
    sortOrder: 4,
    data: {
      root: { props: { ...DEFAULT_ROOT, pageBg: "#f4f6f8" } },
      content: [
        b("Image", { alt: "Banner utama", eager: true }),
        b("Heading", { text: "Daftar sekarang, kuota terbatas", level: "h1", size: 26 }),
        b("Text", { text: "**Gratis konsultasi** untuk pendaftar minggu ini.\nIsi form di bawah, tim kami hubungi lewat WhatsApp." }),
        b("LeadForm", { title: "Isi data kamu", subtitle: "Cuma butuh 10 detik." }),
      ],
    },
  },
];
