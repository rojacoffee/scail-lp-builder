// Generic button icons. Marketplace brand marks are not bundled; these are
// neutral glyphs (bag, store, chat…) that read correctly at button size.
import type { ReactElement } from "react";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const BUTTON_ICONS: Record<string, { label: string; svg: ReactElement | null }> = {
  none: { label: "Tanpa ikon", svg: null },
  shopee: {
    label: "Shopee (tas belanja)",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M5 8h14l-1 12H6L5 8Z" />
        <path d="M9 8a3 3 0 0 1 6 0" />
        <path d="M10 13.5c0 1 1 1.5 2 1.5s2 .5 2 1.5-1 1.5-2 1.5-2-.4-2.2-1" />
      </svg>
    ),
  },
  tokopedia: {
    label: "Tokopedia (toko)",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M4 9l1.5-5h13L20 9" />
        <path d="M4 9h16v11H4z" />
        <path d="M9 9V7a3 3 0 0 1 6 0v2" />
        <circle cx="9.5" cy="14" r="1.2" />
        <circle cx="14.5" cy="14" r="1.2" />
      </svg>
    ),
  },
  tiktok: {
    label: "TikTok (nada)",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
        <path d="M14 3c.5 2.5 2.3 4.2 5 4.5" />
      </svg>
    ),
  },
  whatsapp: {
    label: "WhatsApp (chat)",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19l-4 1Z" />
        <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2L9 9.5Z" />
      </svg>
    ),
  },
  instagram: {
    label: "Instagram",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17" cy="7" r=".6" fill="currentColor" />
      </svg>
    ),
  },
  cart: {
    label: "Keranjang",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <circle cx="9" cy="20" r="1.2" />
        <circle cx="18" cy="20" r="1.2" />
        <path d="M2.5 3h3l2.2 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6.3" />
      </svg>
    ),
  },
  globe: {
    label: "Website",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18" />
      </svg>
    ),
  },
  pin: {
    label: "Lokasi / toko offline",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
    ),
  },
  phone: {
    label: "Telepon",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />
      </svg>
    ),
  },
  arrow: {
    label: "Panah",
    svg: (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    ),
  },
};

export const ICON_OPTIONS = Object.entries(BUTTON_ICONS).map(([value, { label }]) => ({ value, label }));
