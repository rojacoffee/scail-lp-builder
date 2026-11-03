import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { lookup as dnsLookup } from "node:dns";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { brandPageUrl } from "@/lib/hosts";

// Outgoing webhooks: new leads are POSTed as JSON to a URL the brand chose
// (Google Sheets via Apps Script, Zapier, Make, a WA follow-up tool…).
// Signed with HMAC-SHA256 so the receiver can check the sender.

export const WEBHOOK_EVENTS = ["lead.created", "lead.partial"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number] | "test";
export const MAX_WEBHOOKS = 3;

const RETRY_DELAYS_MS = [0, 10_000, 60_000];
const KEEP_DELIVERIES = 50;

export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

/** Only public https endpoints. Private, loopback, link-local and CGNAT (Tailscale) ranges are refused. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return true;
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s);
  }
  return true;
}

export function checkWebhookUrl(raw: string): { url: URL } | { error: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: "Link webhook tidak valid." };
  }
  if (url.protocol !== "https:") return { error: "Link webhook harus diawali https://" };
  if (url.username || url.password) return { error: "Link webhook tidak boleh berisi username atau password." };
  if (url.port && url.port !== "443") return { error: "Link webhook harus memakai port standar (443)." };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? isPrivateAddress(host) : !host.includes(".") || /\.(local|internal|localhost)$/i.test(host) || host === "localhost") {
    return { error: "Link webhook harus alamat publik di internet." };
  }
  if (url.toString().length > 1000) return { error: "Link webhook terlalu panjang." };
  return { url };
}

/** POST with a DNS lookup that refuses private addresses at connect time (no DNS-rebinding bypass). */
function postJson(url: URL, body: string, headers: Record<string, string>): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body).toString(), "User-Agent": "ScailLPBuilder-Webhook/1", ...headers },
        timeout: 10_000,
        // Node asks for every address (options.all) when it races IPv4/IPv6; any private one fails the request.
        lookup: ((hostname: string, options: { all?: boolean; family?: number }, cb: (...args: unknown[]) => void) => {
          dnsLookup(hostname, { family: options.family, all: true }, (err, addresses) => {
            if (err) return cb(err);
            const list = (addresses as { address: string; family: number }[]) ?? [];
            if (list.length === 0) return cb(new Error("alamat tidak ditemukan"));
            if (list.some((a) => isPrivateAddress(a.address))) return cb(new Error("alamat tujuan privat ditolak"));
            if (options.all) return cb(null, list);
            cb(null, list[0].address, list[0].family);
          });
        }) as never,
      },
      (res) => {
        res.resume(); // the receiver's body is not needed
        res.on("end", () => resolve({ status: res.statusCode ?? 0 }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout 10 detik")));
    req.on("error", reject);
    req.end(body);
  });
}

export function signature(secret: string, ts: number, body: string): string {
  return `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;
}

async function leadPayload(leadId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { brand: { select: { slug: true, name: true, homePageId: true } }, page: { select: { id: true, title: true, slug: true } } } });
  if (!lead) return null;
  const f = lead.fields as { values?: Record<string, string>; labels?: Record<string, string> };
  return {
    brand: { slug: lead.brand.slug, name: lead.brand.name },
    lead: {
      id: lead.id,
      status: lead.status,
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      fields: Object.entries(f.values ?? {}).map(([key, value]) => ({ key, label: f.labels?.[key] ?? key, value })),
      attribution: lead.attribution,
      page: lead.page ? { id: lead.page.id, title: lead.page.title, url: brandPageUrl(lead.brand.slug, lead.brand.homePageId === lead.page.id ? null : lead.page.slug) } : null,
      created_at: lead.createdAt.toISOString(),
    },
  };
}

async function deliver(hook: { id: string; url: string; secretEnc: string }, event: WebhookEvent, leadId: string | null, data: unknown, delays = RETRY_DELAYS_MS) {
  const secret = decryptSecret(hook.secretEnc);
  const delivery = await prisma.webhookDelivery.create({ data: { webhookId: hook.id, event, leadId } });
  const body = JSON.stringify({ event, delivery_id: String(delivery.id), sent_at: new Date().toISOString(), ...(data as object) });
  const target = checkWebhookUrl(hook.url);
  let status: number | null = null;
  let error: string | null = null;
  let attempts = 0;
  const started = Date.now();
  if ("error" in target || !secret) {
    error = "error" in target ? target.error : "Secret tidak bisa dibaca";
  } else {
    for (const wait of delays) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      attempts++;
      const ts = Math.floor(Date.now() / 1000);
      try {
        const res = await postJson(target.url, body, { "X-Scail-Event": event, "X-Scail-Delivery": String(delivery.id), "X-Scail-Signature": signature(secret, ts, body) });
        status = res.status;
        error = null;
        // Redirects are not followed but count as delivered: Google Apps Script
        // runs doPost, then answers 302 to its result page.
        if (status >= 200 && status < 400) break;
        error = `HTTP ${status}`;
        // A 4xx other than 408/429 will not get better on retry.
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) break;
      } catch (e) {
        error = e instanceof Error ? e.message.slice(0, 200) : "gagal terhubung";
      }
    }
  }
  await prisma.webhookDelivery.update({
    where: { id: delivery.id },
    data: { status, ok: status !== null && status >= 200 && status < 400, attempts, error, durationMs: Date.now() - started },
  });
  // Keep only the latest deliveries per webhook.
  const old = await prisma.webhookDelivery.findMany({ where: { webhookId: hook.id }, orderBy: { id: "desc" }, skip: KEEP_DELIVERIES, select: { id: true } });
  if (old.length) await prisma.webhookDelivery.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return { ok: status !== null && status >= 200 && status < 400, status, error };
}

/** Fire-and-forget: send a lead event to every active webhook of the brand that wants it. */
export function sendLeadWebhooks(brandId: string, event: Exclude<WebhookEvent, "test">, leadId: string): void {
  void (async () => {
    const hooks = await prisma.webhook.findMany({ where: { brandId, active: true, events: { has: event } } });
    if (hooks.length === 0) return;
    const data = await leadPayload(leadId);
    if (!data) return;
    await Promise.all(hooks.map((h) => deliver(h, event, leadId, data).catch((e) => console.error("webhook delivery failed", h.id, e))));
  })().catch((e) => console.error("webhook send failed", brandId, e));
}

/** Send a sample event now and report the result (used by the "Kirim tes" button). */
export async function sendTestWebhook(hook: { id: string; url: string; secretEnc: string; brand: { slug: string; name: string } }) {
  const sample = {
    brand: { slug: hook.brand.slug, name: hook.brand.name },
    lead: {
      id: "test",
      status: "NEW",
      name: "Contoh Pembeli",
      phone: "6281234567890",
      email: null,
      fields: [
        { key: "nama", label: "Nama", value: "Contoh Pembeli" },
        { key: "wa", label: "Nomor WhatsApp", value: "6281234567890" },
      ],
      attribution: { utm_source: "facebook", utm_campaign: "tes-webhook" },
      page: null,
      created_at: new Date().toISOString(),
    },
  };
  return deliver(hook, "test", null, sample, [0]);
}
