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

export const WEBHOOK_EVENTS = ["lead.created", "lead.partial", "order.paid"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number] | "test";
export const MAX_WEBHOOKS = 3;

const RETRY_DELAYS_MS = [0, 10_000, 60_000];
const KEEP_DELIVERIES = 50;

export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
  );
}

/** Eight 16-bit groups of an IPv6 address (a dotted IPv4 tail is folded in), or null if malformed. */
function v6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/%.*$/, "");
  const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    if (isIP(tail[1]) !== 4) return null;
    const [a, b, c, d] = tail[1].split(".").map(Number);
    s = s.slice(0, -tail[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array(fill).fill("0"), ...rest].map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return groups.length === 8 && groups.every((g) => Number.isFinite(g)) ? groups : null;
}

const v4From = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

/**
 * Only public addresses may receive webhooks. IPv4: private, loopback,
 * link-local, CGNAT (Tailscale), multicast refused. IPv6: only global unicast
 * (2000::/3); addresses carrying an IPv4 inside (mapped, compatible, NAT64,
 * 6to4, Teredo) are judged by that IPv4.
 */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return privateV4(ip);
  if (v !== 6) return true;
  const g = v6Groups(ip);
  if (!g) return true;
  const zeros = (n: number) => g.slice(0, n).every((x) => x === 0);
  if (zeros(5) && g[5] === 0xffff) return privateV4(v4From(g[6], g[7])); // ::ffff:a.b.c.d
  if (zeros(6)) return true; // ::, ::1, ::a.b.c.d (deprecated compat)
  if (g[0] === 0x64 && g[1] === 0xff9b) return privateV4(v4From(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return privateV4(v4From(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // documentation
  return (g[0] & 0xe000) !== 0x2000; // anything outside global unicast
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
    // The lookup hook below never runs for IP-literal hosts, so check those here.
    const literal = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(literal) && isPrivateAddress(literal)) return reject(new Error("alamat tujuan privat ditolak"));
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

/** Fire-and-forget: a WhatsApp order marked paid (Order WA) to webhooks that want order.paid. */
export function sendOrderWebhooks(brandId: string, orderId: string): void {
  void (async () => {
    const hooks = await prisma.webhook.findMany({ where: { brandId, active: true, events: { has: "order.paid" } } });
    if (hooks.length === 0) return;
    const o = await prisma.waOrder.findUnique({
      where: { id: orderId },
      include: { brand: { select: { slug: true, name: true } }, click: { select: { utm: true, createdAt: true, page: { select: { title: true } } } } },
    });
    if (!o || o.status !== "PAID") return;
    const data = {
      brand: { slug: o.brand.slug, name: o.brand.name },
      order: {
        id: o.id,
        value: o.value,
        currency: "IDR",
        items: o.items,
        buyer: { phone: o.buyerPhone, name: o.buyerName, city: o.buyerCity },
        paid_at: o.paidAt.toISOString(),
        match: o.matchMethod,
        click: o.click ? { at: o.click.createdAt.toISOString(), page: o.click.page.title, utm: o.click.utm } : null,
        entered_by: o.csName ?? null,
        meta_purchase: o.capiStatus,
      },
    };
    await Promise.all(hooks.map((h) => deliver(h, "order.paid", null, data).catch((e) => console.error("webhook delivery failed", h.id, e))));
  })().catch((e) => console.error("order webhook failed", brandId, e));
}
