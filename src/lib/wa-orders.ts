import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { resolveCustomHost } from "@/lib/domains";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { sendCapiNow } from "@/lib/capi";
import { isWaCode } from "@/lib/wa-code";

// Order WA (docs/PRD-order-wa.md): WhatsApp clicks from published pages, and
// orders the CS marks paid, sent to Meta as Purchase.

export const OrderWaSchema = z.object({
  enabled: z.boolean().default(true),
  /** Paid orders also feed "Data pembeli" (the "baru beli" notification). */
  addToBuyers: z.boolean().default(false),
});
export type OrderWaSettings = z.infer<typeof OrderWaSchema>;

export function readOrderWa(raw: unknown): OrderWaSettings {
  const parsed = OrderWaSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  return parsed.success ? parsed.data : OrderWaSchema.parse({});
}

/** Meta takes events up to 7 days old; IP and user agent are kept one day longer, then cleared. */
export const CAPI_MAX_AGE_MS = 7 * 24 * 3600_000;
const KEEP_CLIENT_MS = 8 * 24 * 3600_000;
const KEEP_UNMATCHED_CLICKS_MS = 90 * 24 * 3600_000;

const short = (n: number) => z.string().max(n).optional();
const ClickSchema = z.object({
  p: z.string().min(1).max(40),
  b: short(80),
  code: z.string().refine(isWaCode),
  eid: z.string().regex(/^[A-Za-z0-9._-]{0,80}$/).optional(),
  vid: short(64),
  fbp: short(200),
  fbc: short(300),
  gk: z.enum(["gclid", "gbraid", "wbraid"]).optional(),
  gv: z.string().regex(/^[A-Za-z0-9_-]{10,300}$/).optional(),
  url: z.string().max(500).regex(/^https?:\/\//).optional(),
  d: z.enum(["m", "t", "d"]).optional(),
  u: z.object({ s: short(100), m: short(100), c: short(200), t: short(200), r: short(200) }).partial().optional(),
});

/** POST /lpb-wa on a brand host. The brand comes from the host; the page must be published and belong to it. */
export async function recordWaClick(site: string, req: Request, body: unknown): Promise<number> {
  const ip = req.headers.get("cf-connecting-ip") || null;
  if (!rateLimit(`wa-ip:${ip ?? "unknown"}`, 30, 60_000).ok) return 429;
  const parsed = ClickSchema.safeParse(body);
  if (!parsed.success) return 400;
  const c = parsed.data;
  let brandSlug = site;
  if (site.includes(".")) {
    const custom = await resolveCustomHost(site);
    if (!custom) return 404;
    brandSlug = custom.brandSlug;
  }
  const page = await prisma.page.findFirst({
    where: { id: c.p, status: "PUBLISHED", brand: { slug: brandSlug, active: true } },
    select: { id: true, brandId: true, brand: { select: { orderWa: true } } },
  });
  if (!page || !readOrderWa(page.brand.orderWa).enabled) return 404;
  if (!rateLimit(`wa-page:${page.id}`, 600, 60_000).ok) return 429;
  const ua = req.headers.get("user-agent")?.slice(0, 400) || null;
  const utm = Object.fromEntries(
    Object.entries({ source: c.u?.s, medium: c.u?.m, campaign: c.u?.c, content: c.u?.t, term: c.u?.r }).filter(([, v]) => v),
  );
  await prisma.waClick.createMany({
    data: [
      {
        brandId: page.brandId,
        pageId: page.id,
        blockId: c.b || null,
        code: c.code,
        eventId: c.eid || null,
        visitorId: c.vid || null,
        fbp: c.fbp || null,
        fbc: c.fbc || null,
        gclid: c.gk === "gclid" ? c.gv ?? null : null,
        gbraid: c.gk === "gbraid" ? c.gv ?? null : null,
        wbraid: c.gk === "wbraid" ? c.gv ?? null : null,
        ipEnc: ip ? encryptSecret(ip) : null,
        uaEnc: ua ? encryptSecret(ua) : null,
        utm,
        device: c.d ?? null,
        url: c.url ?? null,
      },
    ],
    // Same code twice (a double beacon, or a 1-in-a-trillion clash): keep the first.
    skipDuplicates: true,
  });
  return 204;
}

/* ------------------------------------------------------------------ orders */

const firstName = (name: string | null) => (name ? name.trim().split(/\s+/)[0] : null);

/**
 * Send the Purchase for one order and store the outcome. event_id is fixed per
 * order (wo_<id>), so a resend is deduplicated by Meta.
 */
export async function sendOrderPurchase(orderId: string): Promise<{ status: "SENT" | "FAILED" | "SKIPPED"; error: string | null }> {
  const order = await prisma.waOrder.findUniqueOrThrow({
    where: { id: orderId },
    include: { click: { include: { page: { select: { pixelOverride: true } } } } },
  });
  let status: "SENT" | "FAILED" | "SKIPPED";
  let error: string | null = null;
  if (order.status !== "PAID") {
    status = "SKIPPED";
    error = "Order dibatalkan.";
  } else if (Date.now() - order.paidAt.getTime() > CAPI_MAX_AGE_MS) {
    status = "SKIPPED";
    error = "Tanggal bayar lebih dari 7 hari lalu; Meta tidak menerima event selama itu.";
  } else {
    const click = order.click;
    const res = await sendCapiNow(
      order.brandId,
      [
        {
          name: "Purchase",
          id: `wo_${order.id}`,
          time: order.paidAt,
          url: click?.url ?? null,
          ip: click?.ipEnc ? decryptSecret(click.ipEnc) : null,
          ua: click?.uaEnc ? decryptSecret(click.uaEnc) : null,
          fbp: click?.fbp ?? null,
          fbc: click?.fbc ?? null,
          visitorId: click?.visitorId ?? null,
          phone: order.buyerPhone,
          firstName: firstName(order.buyerName),
          city: order.buyerCity,
          indonesia: true,
          value: order.value,
          contentName: order.items,
          orderId: order.id,
        },
      ],
      click?.page.pixelOverride ?? [],
    );
    if (res.skipped) {
      status = "SKIPPED";
      error = res.skipped;
    } else if (res.failed.length && res.sent === 0) {
      status = "FAILED";
      error = res.failed.map((f) => `${f.pixelId}: ${f.error}`).join("; ").slice(0, 500);
    } else {
      status = "SENT";
      error = res.failed.length ? `Sebagian pixel gagal: ${res.failed.map((f) => f.pixelId).join(", ")}` : null;
    }
  }
  await prisma.waOrder.update({ where: { id: order.id }, data: { capiStatus: status, capiError: error, ...(status === "SENT" ? { capiSentAt: new Date() } : {}) } });
  return { status, error };
}

/** Daily: clear IP/user agent after 8 days, drop clicks without an order after 90 days. */
export async function pruneWaClicks(): Promise<void> {
  await prisma.waClick.updateMany({
    where: { createdAt: { lt: new Date(Date.now() - KEEP_CLIENT_MS) }, OR: [{ ipEnc: { not: null } }, { uaEnc: { not: null } }] },
    data: { ipEnc: null, uaEnc: null },
  });
  await prisma.waClick.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_UNMATCHED_CLICKS_MS) }, orders: { none: {} } } });
}

/* ---------------------------------------------- shared by dashboard + CS link */

export type { ClickCard, OrderInputValue } from "./wa-orders-types";
import type { ClickCard, OrderInputValue } from "./wa-orders-types";

const fmtWib = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const DEVICE: Record<string, string> = { m: "HP", t: "Tablet", d: "Desktop" };
const CLICK_SELECT = { id: true, createdAt: true, utm: true, device: true, page: { select: { title: true } }, _count: { select: { orders: { where: { status: "PAID" as const } } } } };

function card(c: { id: string; createdAt: Date; utm: unknown; device: string | null; page: { title: string }; _count: { orders: number } }): ClickCard {
  const u = (c.utm ?? {}) as Record<string, string>;
  return {
    id: c.id,
    at: fmtWib(c.createdAt),
    atIso: c.createdAt.toISOString(),
    page: c.page.title,
    campaign: u.campaign || null,
    content: u.content || null,
    source: u.source || null,
    device: c.device ? DEVICE[c.device] ?? c.device : null,
    orders: c._count.orders,
  };
}

export async function findClickByCodes(brandId: string, codes: string[]): Promise<ClickCard | null> {
  const valid = codes.filter(isWaCode).slice(0, 4);
  if (valid.length === 0) return null;
  const click = await prisma.waClick.findFirst({ where: { brandId, code: { in: valid } }, select: CLICK_SELECT });
  return click ? card(click) : null;
}

/** WhatsApp clicks from 30 minutes before to 5 minutes after the time the chat came in (WIB datetime-local). */
export async function clicksAround(brandId: string, chatAtLocal: string): Promise<ClickCard[] | null> {
  const m = chatAtLocal.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
  if (!m) return null;
  const at = new Date(`${m[1]}T${m[2]}:00+07:00`);
  const clicks = await prisma.waClick.findMany({
    where: { brandId, createdAt: { gte: new Date(at.getTime() - 30 * 60_000), lte: new Date(at.getTime() + 5 * 60_000) } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: CLICK_SELECT,
  });
  return clicks.map(card);
}

const OrderInput = z.object({
  clickId: z.string().max(40).nullable(),
  match: z.enum(["CODE", "TIME", "NONE"]),
  phone: z.string().trim().min(1, "Isi nomor WA pembeli.").max(30),
  name: z.string().trim().max(80).optional(),
  city: z.string().trim().max(60).optional(),
  value: z.coerce.number().int("Nilai order harus angka bulat.").min(1, "Isi nilai order.").max(10_000_000_000, "Nilai order terlalu besar."),
  items: z.string().trim().max(200).optional(),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Tanggal bayar tidak valid."),
});


/** Validate, store, send Purchase, optional Data pembeli copy and webhook. */
export async function createOrder(
  brandId: string,
  input: OrderInputValue,
  actor: { userId?: string; csLinkId?: string; csName?: string },
): Promise<{ error?: string; ok?: string; capi?: string; orderId?: string }> {
  const parsed = OrderInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Isian tidak valid." };
  const d = parsed.data;
  const phone = normalizePhone(d.phone);
  if (phone.length < 9 || phone.length > 15) return { error: "Nomor WA pembeli tidak valid." };
  const paidAt = new Date(`${d.paidAt}:00+07:00`);
  if (paidAt.getTime() > Date.now() + 10 * 60_000) return { error: "Tanggal bayar tidak boleh di masa depan." };
  const click = d.clickId ? await prisma.waClick.findFirst({ where: { id: d.clickId, brandId }, select: { id: true } }) : null;
  if (d.clickId && !click) return { error: "Klik tidak ditemukan." };

  const order = await prisma.waOrder.create({
    data: {
      brandId,
      clickId: click?.id ?? null,
      matchMethod: click ? (d.match === "CODE" ? "CODE" : "TIME") : "NONE",
      buyerPhone: phone,
      buyerName: d.name || null,
      buyerCity: d.city || null,
      value: d.value,
      items: d.items || null,
      paidAt,
      createdById: actor.userId ?? null,
      csLinkId: actor.csLinkId ?? null,
      csName: actor.csName?.slice(0, 60) || null,
    },
  });
  const capi = await sendOrderPurchase(order.id);
  const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { orderWa: true } });
  if (readOrderWa(brand?.orderWa).addToBuyers && d.name) {
    await prisma.buyerProof.create({ data: { brandId, name: d.name, city: d.city || null, product: d.items || null, source: "WHATSAPP", orderedAt: paidAt } }).catch(() => {});
  }
  const { sendOrderWebhooks } = await import("@/lib/webhooks");
  sendOrderWebhooks(brandId, order.id);
  const capiText =
    capi.status === "SENT" ? "Purchase terkirim ke Meta." : capi.status === "FAILED" ? `Purchase gagal dikirim: ${capi.error}` : `Purchase tidak dikirim: ${capi.error}`;
  return { ok: "Order tersimpan.", capi: capiText, orderId: order.id };
}

/** 08…, +62…, 62… → 62… */
function normalizePhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  return d.startsWith("0") ? `62${d.slice(1)}` : d.startsWith("8") ? `62${d}` : d;
}

/* ----------------------------------------------------------------- reports */

export type WaReportRow = { key: string; clicks: number; orders: number; revenue: number; cancelled: number };

/**
 * Clicks, paid orders and revenue for a WIB date range, grouped by UTM campaign,
 * UTM content (ad) or page. Orders count on the click's group; orders without a
 * click are reported separately. Order dates use paidAt, clicks createdAt.
 */
export async function waReport(brandId: string, from: string, to: string, by: "campaign" | "content" | "page") {
  const gte = new Date(`${from}T00:00:00+07:00`);
  const lte = new Date(`${to}T23:59:59.999+07:00`);
  const [clicks, orders] = await Promise.all([
    prisma.waClick.findMany({ where: { brandId, createdAt: { gte, lte } }, select: { utm: true, page: { select: { title: true } } } }),
    prisma.waOrder.findMany({
      where: { brandId, paidAt: { gte, lte } },
      select: { value: true, status: true, clickId: true, click: { select: { utm: true, page: { select: { title: true } } } } },
    }),
  ]);
  const keyOf = (c: { utm: unknown; page: { title: string } }) => {
    const u = (c.utm ?? {}) as Record<string, string>;
    return (by === "page" ? c.page.title : by === "content" ? u.content : u.campaign) || "(tanpa UTM)";
  };
  const rows = new Map<string, WaReportRow>();
  const row = (k: string) => rows.get(k) ?? rows.set(k, { key: k, clicks: 0, orders: 0, revenue: 0, cancelled: 0 }).get(k)!;
  for (const c of clicks) row(keyOf(c)).clicks++;
  const unmatched = { orders: 0, revenue: 0 };
  for (const o of orders) {
    if (!o.click) {
      if (o.status === "PAID") {
        unmatched.orders++;
        unmatched.revenue += o.value;
      }
      continue;
    }
    const r = row(keyOf(o.click));
    if (o.status === "PAID") {
      r.orders++;
      r.revenue += o.value;
    } else r.cancelled++;
  }
  const list = [...rows.values()].sort((a, b) => b.revenue - a.revenue || b.clicks - a.clicks);
  const total = list.reduce(
    (t, r) => ({ clicks: t.clicks + r.clicks, orders: t.orders + r.orders, revenue: t.revenue + r.revenue }),
    { clicks: 0, orders: unmatched.orders, revenue: unmatched.revenue },
  );
  return { rows: list, unmatched, total };
}
