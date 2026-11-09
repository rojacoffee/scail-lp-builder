// Default props per block. Pure module shared by the Puck config (insert
// defaults) and the seeded templates, so both start from the same values.
import { DEFAULT_ACTION, type ButtonAction } from "./action";
import type { ButtonItem, ButtonStyle } from "./components";
import { LEAD_FORM_DEFAULTS } from "./lead-form";
import { FAQ_DEFAULTS, TESTIMONIAL_DEFAULTS } from "./proof";
import { SOCIAL_PROOF_DEFAULTS } from "./social-proof";

export const spacingDefaults = { padY: 0, padX: 0, bg: "" };

export const shopeeButton: ButtonStyle = {
  label: "Pesan via Shopee",
  subLabel: "Bisa COD & Gratis Ongkir",
  icon: "shopee",
  iconStyle: "auto",
  iconImage: null,
  bgColor: "#ee4d2d",
  textColor: "#ffffff",
  borderColor: "",
  radius: 12,
  size: "md",
  fullWidth: true,
  pulse: false,
  shadow: false,
};

export const wishlistAction: ButtonAction = { ...DEFAULT_ACTION, metaEvent: "AddToWishlist" };

export const buttonItemDefault: ButtonItem = { ...shopeeButton, action: wishlistAction };

export const productDefault = {
  image: null,
  name: "Nama produk",
  price: "Rp 0",
  strikePrice: "",
  badge: "",
  buttonLabel: "",
  action: wishlistAction,
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export const BLOCK_DEFAULTS: Record<string, Record<string, any>> = {
  Image: { image: null, alt: "", radius: 0, clickable: false, action: DEFAULT_ACTION, eager: false, ...spacingDefaults, anchor: "" },
  Button: { ...buttonItemDefault, ...spacingDefaults, padY: 8, padX: 16, anchor: "" },
  ButtonStack: {
    buttons: [
      buttonItemDefault,
      { ...shopeeButton, label: "Pesan via Tokopedia", subLabel: "", icon: "tokopedia", bgColor: "#03ac0e", action: wishlistAction },
      { ...shopeeButton, label: "TikTok Shop", subLabel: "", icon: "tiktok", bgColor: "#111111", action: wishlistAction },
    ],
    gap: 12,
    ...spacingDefaults,
    padY: 12,
    padX: 16,
    anchor: "",
  },
  ProductGrid: {
    products: [
      { ...productDefault, name: "Produk A", price: "Rp 189.000" },
      { ...productDefault, name: "Produk B", price: "Rp 215.000" },
    ],
    columns: 2,
    gap: 16,
    cardRadius: 0,
    nameColor: "",
    priceColor: "",
    badgeBg: "#e03131",
    badgeColor: "#ffffff",
    button: { ...shopeeButton, label: "Cek di Shopee", subLabel: "", size: "sm", radius: 6 },
    imageClickable: false,
    oddLast: "left",
    nameSize: "m",
    priceSize: "m",
    nameLines: "0",
    ...spacingDefaults,
    padY: 16,
    padX: 16,
    anchor: "",
  },
  Heading: { text: "Judul promo kamu", level: "h2", align: "center", size: 26, weight: "800", color: "", ...spacingDefaults, padY: 12, padX: 16, anchor: "" },
  Text: { text: "Tulis deskripsi singkat di sini.", align: "center", size: 16, color: "", ...spacingDefaults, padY: 8, padX: 16, anchor: "" },
  Spacer: { height: 24, line: false, lineColor: "#dddddd", padX: 16, bg: "" },
  Gallery: {
    mode: "carousel",
    items: [],
    cardWidth: 85,
    gap: 12,
    radius: 0,
    autoplay: 0,
    dots: true,
    dotColor: "",
    columns: 2,
    ratio: "auto",
    ...spacingDefaults,
    padY: 8,
    padX: 16,
    anchor: "",
  },
  LogoStrip: { title: "", titleColor: "", logos: [], columns: 4, gap: 12, ...spacingDefaults, padY: 16, padX: 16, anchor: "" },
  Video: { source: "youtube", youtubeUrl: "", mp4Url: "", poster: null, ratio: "16/9", autoplayMuted: false, ...spacingDefaults, anchor: "" },
  Countdown: {
    title: "Promo berakhir dalam",
    endsAt: "",
    doneText: "Promo sudah berakhir",
    titleColor: "",
    boxBg: "#0b2540",
    numColor: "#ffffff",
    ...spacingDefaults,
    padY: 16,
    padX: 16,
    anchor: "",
  },
  StickyCta: { ...buttonItemDefault, size: "lg", showAfter: 20, barBg: "rgba(255,255,255,0.95)" },
  Section: { content: [], bgImage: null, radius: 0, ...spacingDefaults, padY: 16, padX: 0, anchor: "" },
  LeadForm: LEAD_FORM_DEFAULTS,
  Testimonial: TESTIMONIAL_DEFAULTS,
  Faq: FAQ_DEFAULTS,
  SocialProof: SOCIAL_PROOF_DEFAULTS,
};
