// Button icons: official brand logos (files in public/lpb/logo, in brand
// colour and white) plus neutral glyphs for everything else.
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

export const BRAND_LOGOS: Record<string, { label: string; ext: "svg" | "png" }> = {
  shopee: { label: "Shopee", ext: "svg" },
  tokopedia: { label: "Tokopedia", ext: "png" },
  tiktok: { label: "TikTok / TikTok Shop", ext: "svg" },
  whatsapp: { label: "WhatsApp", ext: "svg" },
  instagram: { label: "Instagram", ext: "svg" },
  facebook: { label: "Facebook", ext: "svg" },
  youtube: { label: "YouTube", ext: "svg" },
  telegram: { label: "Telegram", ext: "svg" },
  line: { label: "LINE", ext: "svg" },
  x: { label: "X (Twitter)", ext: "svg" },
  threads: { label: "Threads", ext: "svg" },
};

export type IconStyle = "auto" | "color" | "white";

/** Relative luminance of a #rgb/#rrggbb colour; light when unknown. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 1;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Logo file for a button; "auto" uses white on dark or saturated buttons. */
export function brandLogoSrc(icon: string, style: IconStyle | undefined, buttonBg: string): string | null {
  const logo = BRAND_LOGOS[icon];
  if (!logo) return null;
  const variant = style === "color" || style === "white" ? style : luminance(buttonBg) < 0.5 ? "white" : "color";
  return `/lpb/logo/${icon}-${variant}.${logo.ext}`;
}

export const ICON_OPTIONS = [
  { value: "none", label: "Tanpa ikon" },
  ...Object.entries(BRAND_LOGOS).map(([value, { label }]) => ({ value, label: `Logo ${label}` })),
  ...Object.entries(BUTTON_ICONS)
    .filter(([k]) => k !== "none")
    .map(([value, { label }]) => ({ value, label })),
];
