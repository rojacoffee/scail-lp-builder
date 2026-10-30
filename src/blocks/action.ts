// ButtonAction: one shape for everything clickable on a page (PRD §4.4).
// Pure module: used by block renders (server and editor) and the editor fields.

export const META_EVENTS = [
  "ViewContent",
  "AddToWishlist",
  "AddToCart",
  "InitiateCheckout",
  "Lead",
  "Contact",
  "CompleteRegistration",
  "Purchase",
  "Search",
  "Subscribe",
] as const;
export type MetaEvent = (typeof META_EVENTS)[number];

export const TIKTOK_EVENTS = [
  "ViewContent",
  "AddToWishlist",
  "AddToCart",
  "InitiateCheckout",
  "SubmitForm",
  "Contact",
  "CompleteRegistration",
  "CompletePayment",
  "Search",
  "Subscribe",
  "ClickButton",
] as const;
export type TiktokEvent = (typeof TIKTOK_EVENTS)[number];

/** Meta → TikTok equivalents used when the TikTok event is set to "auto". */
export const META_TO_TIKTOK: Record<MetaEvent, TiktokEvent> = {
  ViewContent: "ViewContent",
  AddToWishlist: "AddToWishlist",
  AddToCart: "AddToCart",
  InitiateCheckout: "InitiateCheckout",
  Lead: "SubmitForm",
  Contact: "Contact",
  CompleteRegistration: "CompleteRegistration",
  Purchase: "CompletePayment",
  Search: "Search",
  Subscribe: "Subscribe",
};

export type ButtonAction = {
  type: "url" | "whatsapp" | "scroll" | "none";
  url: string;
  waNumber: string;
  waMessage: string;
  targetAnchor: string;
  openInApp: boolean;
  forwardUtm: boolean;
  newTab: boolean;
  /** "" = no Meta event, "custom" = use metaCustomEvent. */
  metaEvent: MetaEvent | "custom" | "";
  metaCustomEvent: string;
  /** "auto" = map from Meta event, "" = none. */
  tiktokEvent: TiktokEvent | "auto" | "";
  ga4Event: string;
  value: number | null;
  contentName: string;
  trackingLabel: string;
};

export const DEFAULT_ACTION: ButtonAction = {
  type: "url",
  url: "",
  waNumber: "",
  waMessage: "",
  targetAnchor: "",
  openInApp: true,
  forwardUtm: true,
  newTab: false,
  metaEvent: "",
  metaCustomEvent: "",
  tiktokEvent: "auto",
  ga4Event: "",
  value: null,
  contentName: "",
  trackingLabel: "",
};

export function withActionDefaults(action: Partial<ButtonAction> | undefined | null): ButtonAction {
  return { ...DEFAULT_ACTION, ...(action ?? {}) };
}

const SHOPEE_HOST = /^(?:www\.)?shopee\.co\.id$/i;

/**
 * Turn a full shopee.co.id URL into its universal-link form so mobile visitors
 * land in the Shopee app (pattern taken from the Niera and Trueve pages).
 * Short links (s.shopee.co.id) already deep-link and are left alone.
 */
export function toAppLink(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (SHOPEE_HOST.test(url.hostname) && !url.pathname.startsWith("/universal-link/")) {
    const path = url.pathname.replace(/^\/+/, "");
    if (!path) return rawUrl;
    const out = new URL(`https://shopee.co.id/universal-link/${path}`);
    url.searchParams.forEach((v, k) => out.searchParams.set(k, v));
    out.searchParams.set("deep_and_web", "1");
    return out.toString();
  }
  return rawUrl;
}

export function normalizeWaNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

/** The href the link carries before any client-side enrichment (UTM forwarding). */
export function actionHref(action: ButtonAction, fallbackWa?: string | null): string | undefined {
  switch (action.type) {
    case "url": {
      const url = action.url.trim();
      if (!url) return undefined;
      if (!/^(https?:|mailto:|tel:)/i.test(url)) return undefined;
      return action.openInApp ? toAppLink(url) : url;
    }
    case "whatsapp": {
      const number = normalizeWaNumber(action.waNumber || fallbackWa || "");
      if (!number) return undefined;
      const text = action.waMessage.trim();
      return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
    }
    case "scroll":
      return action.targetAnchor ? `#${action.targetAnchor.replace(/^#/, "")}` : undefined;
    default:
      return undefined;
  }
}

/** Compact payload for the public runtime (public/lpb/runtime.js). Empty keys are dropped. */
export function actionPayload(action: ButtonAction, label: string): string | undefined {
  const meta = action.metaEvent === "custom" ? action.metaCustomEvent.trim() : action.metaEvent;
  const isStandardMeta = action.metaEvent !== "custom" && action.metaEvent !== "";
  let tiktok: string = action.tiktokEvent;
  if (tiktok === "auto") tiktok = isStandardMeta ? META_TO_TIKTOK[action.metaEvent as MetaEvent] : "";
  const payload: Record<string, string | number | boolean> = {};
  if (meta) payload.m = meta;
  if (action.metaEvent === "custom" && meta) payload.mc = true;
  if (tiktok) payload.t = tiktok;
  if (action.ga4Event.trim()) payload.g = action.ga4Event.trim();
  if (action.value != null && !Number.isNaN(action.value)) payload.v = action.value;
  if (action.contentName.trim()) payload.n = action.contentName.trim();
  if (action.forwardUtm && action.type === "url") payload.u = true;
  payload.l = (action.trackingLabel || label || "button").slice(0, 80);
  return JSON.stringify(payload);
}

/**
 * Analytics label for a clickable product photo: the button's label with a
 * prefix, so photo and button clicks are counted apart while firing the same event.
 */
export function productImageLabel(action: Partial<ButtonAction> | undefined, name: string): string {
  return `Gambar: ${action?.trackingLabel || name || "produk"}`.slice(0, 80);
}

/** Analytics label of a gallery image, shared with the server-side event lookup. */
export function galleryItemLabel(alt: string | undefined, index: number): string {
  return alt || `Gambar ${index + 1}`;
}

/** Props to spread on the clickable element. */
export function actionAttrs(
  rawAction: Partial<ButtonAction> | undefined,
  label: string,
  fallbackWa?: string | null,
): Record<string, string | undefined> {
  const action = withActionDefaults(rawAction);
  if (action.type === "none") return {};
  const href = actionHref(action, fallbackWa);
  const external = action.type === "url" || action.type === "whatsapp";
  return {
    href,
    "data-lpb": actionPayload(action, label),
    target: external && action.newTab ? "_blank" : undefined,
    rel: external ? "noopener" : undefined,
  };
}

/** Does this action fire any pixel event? Used by the publish tracking check. */
export function actionHasEvent(rawAction: Partial<ButtonAction> | undefined): boolean {
  const a = withActionDefaults(rawAction);
  return (a.metaEvent !== "" && (a.metaEvent !== "custom" || !!a.metaCustomEvent.trim())) || !!a.ga4Event.trim();
}
