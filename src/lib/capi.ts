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
  return ud;
}

/** Pixels a page uses: the page's own selection when set, otherwise all of the brand's. */
export function pagePixels(all: string[], pageOverride: string[]): string[] {
  return pageOverride.length ? all.filter((id) => pageOverride.includes(id)) : all;
}

/**
 * Fire-and-forget: send to the page's Meta pixels that have a CAPI token. The
 * page's pixel selection applies here exactly as it does in the browser.
 */
export function sendCapi(brandId: string, events: CapiEvent[], pageOverride: string[]): void {
  if (events.length === 0) return;
  void (async () => {
    const t = await prisma.trackingConfig.findUnique({ where: { brandId } });
    if (!t) return;
    const tokens = readCapiTokens(t.metaCapiTokenEnc);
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
      },
    }));
    for (const pixelId of pagePixels(t.metaPixelIds, pageOverride)) {
      const token = tokens[pixelId];
      if (!token) continue;
      const body = { data, ...(t.metaTestEventCode ? { test_event_code: t.metaTestEventCode } : {}) };
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch(`${GRAPH}/${pixelId}/events?access_token=${encodeURIComponent(token)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        }).catch(() => null);
        if (res?.ok) break;
        const detail = res ? (await res.text()).slice(0, 300) : "network error";
        console.error("capi send failed", pixelId, res?.status ?? 0, detail);
        // 4xx means the request itself is wrong (bad token, bad payload): don't retry.
        if (res && res.status >= 400 && res.status < 500) break;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  })().catch((e) => console.error("capi crashed", e));
}
