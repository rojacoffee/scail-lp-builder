import "server-only";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, sha256 } from "@/lib/crypto";

// Meta Conversions API (PRD FR-25). Events carry the same event_id as the
// browser pixel so Meta deduplicates them. Personal data is SHA-256 hashed.

const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v26.0"}`;

export type CapiEvent = {
  name: string;
  id: string;
  time: Date;
  url: string | null;
  ip: string | null;
  ua: string | null;
  fbp: string | null;
  fbc: string | null;
  visitorId: string | null;
  phone?: string | null;
  email?: string | null;
  value?: number | null;
  contentName?: string | null;
  /** First name (hashed). */
  firstName?: string | null;
  /** City (hashed, lowercase without spaces as Meta asks). */
  city?: string | null;
  /** Sends country "id" (hashed) with the event. */
  indonesia?: boolean;
  orderId?: string | null;
};

/** pixelId → token; stored encrypted as one JSON blob. */
export function readCapiTokens(enc: string | null | undefined): Record<string, string> {
  if (!enc) return {};
  const plain = decryptSecret(enc);
  if (!plain) return {};
  try {
    return JSON.parse(plain) as Record<string, string>;
  } catch {
    return {};
  }
}

export function writeCapiTokens(tokens: Record<string, string>): string | null {
  return Object.keys(tokens).length ? encryptSecret(JSON.stringify(tokens)) : null;
}

function userData(e: CapiEvent) {
  const ud: Record<string, unknown> = {};
  if (e.ip) ud.client_ip_address = e.ip;
  if (e.ua) ud.client_user_agent = e.ua;
  if (e.fbp) ud.fbp = e.fbp;
  if (e.fbc) ud.fbc = e.fbc;
  if (e.visitorId) ud.external_id = [sha256(e.visitorId)];
  if (e.phone) ud.ph = [sha256(e.phone.replace(/\D/g, ""))];
  if (e.email) ud.em = [sha256(e.email.trim().toLowerCase())];
  if (e.firstName) ud.fn = [sha256(e.firstName.trim().toLowerCase())];
  if (e.city) ud.ct = [sha256(e.city.toLowerCase().replace(/[^a-z]/g, ""))];
  if (e.indonesia) ud.country = [sha256("id")];
  return ud;
}

/** Pixels a page uses: the page's own selection when set, otherwise all of the brand's. */
export function pagePixels(all: string[], pageOverride: string[]): string[] {
  return pageOverride.length ? all.filter((id) => pageOverride.includes(id)) : all;
}

export type CapiResult = { sent: number; failed: { pixelId: string; error: string }[]; skipped: string | null };

/**
 * Send to the page's Meta pixels that have a CAPI token and report what happened.
 * The page's pixel selection applies here exactly as it does in the browser.
 */
export async function sendCapiNow(brandId: string, events: CapiEvent[], pageOverride: string[]): Promise<CapiResult> {
  if (events.length === 0) return { sent: 0, failed: [], skipped: "Tidak ada event." };
  const t = await prisma.trackingConfig.findUnique({ where: { brandId } });
  if (!t || t.metaPixelIds.length === 0) return { sent: 0, failed: [], skipped: "Workspace belum punya Meta Pixel." };
  const tokens = readCapiTokens(t.metaCapiTokenEnc);
  const pixels = pagePixels(t.metaPixelIds, pageOverride).filter((id) => tokens[id]);
  if (pixels.length === 0) return { sent: 0, failed: [], skipped: "Pixel belum punya token CAPI." };
  const data = events.map((e) => ({
    event_name: e.name,
    event_time: Math.floor(e.time.getTime() / 1000),
    event_id: e.id,
    action_source: "website",
    ...(e.url ? { event_source_url: e.url } : {}),
    user_data: userData(e),
    custom_data: {
      ...(typeof e.value === "number" ? { value: e.value, currency: "IDR" } : {}),
      ...(e.contentName ? { content_name: e.contentName } : {}),
      ...(e.orderId ? { order_id: e.orderId } : {}),
    },
  }));
  const result: CapiResult = { sent: 0, failed: [], skipped: null };
  for (const pixelId of pixels) {
    const body = { data, ...(t.metaTestEventCode ? { test_event_code: t.metaTestEventCode } : {}) };
    let error = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`${GRAPH}/${pixelId}/events?access_token=${encodeURIComponent(tokens[pixelId])}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (res?.ok) {
        error = "";
        break;
      }
      const detail = res ? (await res.text()).slice(0, 300) : "network error";
      error = res ? `HTTP ${res.status}: ${metaMessage(detail)}` : "Tidak bisa menghubungi Meta.";
      console.error("capi send failed", pixelId, res?.status ?? 0, detail);
      // 4xx means the request itself is wrong (bad token, bad payload): don't retry.
      if (res && res.status >= 400 && res.status < 500) break;
      await new Promise((r) => setTimeout(r, 3000));
    }
    if (error) result.failed.push({ pixelId, error });
    else result.sent++;
  }
  return result;
}

function metaMessage(body: string): string {
  try {
    return String((JSON.parse(body) as { error?: { message?: string } }).error?.message ?? body).slice(0, 200);
  } catch {
    return body.slice(0, 200);
  }
}

/** Fire-and-forget version of sendCapiNow, for page events. */
export function sendCapi(brandId: string, events: CapiEvent[], pageOverride: string[]): void {
  void sendCapiNow(brandId, events, pageOverride).catch((e) => console.error("capi crashed", e));
}
