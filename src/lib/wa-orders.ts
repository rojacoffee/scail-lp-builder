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
