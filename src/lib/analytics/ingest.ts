import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { rateLimit, rateLimitN } from "@/lib/rate-limit";
import { resolveCustomHost } from "@/lib/domains";
import { EVENT_TYPES, insertEvents, type EventRow } from "./store";
import { sendCapi } from "@/lib/capi";
import { ctaEventFromPage } from "@/lib/page-data";
import type { PageData } from "@/blocks/render";

const short = (n: number) => z.string().max(n).optional();

const BatchSchema = z.object({
  p: z.string().min(1).max(40),
  v: short(40),
  /** A/B arm id from the page markup; checked against the page below. */
  x: short(40),
  vid: z.string().min(4).max(64),
  sid: z.string().min(4).max(64),
  d: z.enum(["m", "t", "d"]).optional(),
  w: z.number().int().min(0).max(10000).optional(),
  u: z.object({ s: short(100), m: short(100), c: short(200), t: short(200) }).partial().optional(),
  r: short(200),
  fbp: short(200),
  fbc: short(300),
  url: z.string().max(500).regex(/^https?:\/\//).optional(),
  e: z
    .array(
      z.object({
        t: z.enum(EVENT_TYPES),
        b: short(80),
        l: short(120),
        v: z.number().int().min(0).max(100000).optional(),
        x: z.number().min(0).max(1).optional(),
        y: z.number().min(0).max(1).optional(),
        /** ms since the event happened, so batched events keep their time. */
        o: z.number().int().min(0).max(10 * 60_000).optional(),
        /** Pixel eventID of a CTA click; the event itself is resolved server-side. */
        i: z.string().regex(/^[A-Za-z0-9._-]{1,80}$/).optional(),
        // Sent by the runtime for convenience but ignored: the server reads them from the published page.
        m: short(60),
        mc: z.boolean().optional(),
        cv: z.number().optional(),
        cn: short(120),
      }),
    )
    .min(1)
    .max(50),
});

const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime/i;

export async function ingestBatch(site: string, req: Request, body: unknown): Promise<{ status: number }> {
  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || BOT_UA.test(ua)) return { status: 204 };
  // The app listens on 127.0.0.1 behind Cloudflare Tunnel, so cf-connecting-ip is set by Cloudflare.
  const ip = req.headers.get("cf-connecting-ip") || null;
  if (!rateLimit(`ev-ip:${ip ?? "unknown"}`, 120, 60_000).ok) return { status: 429 };

  const parsed = BatchSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const b = parsed.data;

  // Brand comes from the host, never from the payload; the page must belong to it.
  let brandSlug = site;
  if (site.includes(".")) {
    const custom = await resolveCustomHost(site);
    if (!custom) return { status: 404 };
    brandSlug = custom.brandSlug;
  }
  const page = await prisma.page.findFirst({
    where: { id: b.p, status: "PUBLISHED", brand: { slug: brandSlug, active: true } },
    select: { id: true, brandId: true, publishedVersionId: true, pixelOverride: true },
  });
  if (!page) return { status: 404 };
  // Budgets count events, not batches (a batch holds up to 50), so a flood cannot fill the disk.
  if (!rateLimit(`ev-page:${page.id}`, 3000, 60_000).ok) return { status: 429 };
  if (!rateLimitN(`ev-page-n:${page.id}`, b.e.length, 30_000, 60_000).ok) return { status: 429 };
  if (!rateLimitN(`ev-vid-n:${b.vid}`, b.e.length, 1_000, 10 * 60_000).ok) return { status: 429 };

  const now = Date.now();
  const country = (req.headers.get("cf-ipcountry") ?? "").slice(0, 2) || null;
  // A cached page may still report an older version of this page; anything else is replaced.
  const [versionOk, armOk] = await Promise.all([
    b.v && b.v !== page.publishedVersionId ? versionOfPage(b.v, page.id) : Promise.resolve(true),
    b.x ? armOfPage(b.x, page.id) : Promise.resolve(false),
  ]);
  const versionId = versionOk ? b.v || page.publishedVersionId : page.publishedVersionId;
  const variantId = armOk ? b.x! : null;
  const rows: EventRow[] = b.e.map((e) => ({
    ts: new Date(now - (e.o ?? 0)),
    brandId: page.brandId,
    pageId: page.id,
    versionId,
    visitorId: b.vid,
    sessionId: b.sid,
    type: e.t,
    blockId: e.b ?? null,
    label: e.l ?? null,
    value: e.v ?? null,
    x: e.x ?? null,
    y: e.y ?? null,
    device: b.d ?? null,
    vw: b.w ?? null,
    utmSource: b.u?.s || null,
    utmMedium: b.u?.m || null,
    utmCampaign: b.u?.c || null,
    utmContent: b.u?.t || null,
    refHost: b.r || null,
    country,
    variantId,
  }));
  await insertEvents(rows.filter((r) => r.type !== "lead"));
  const claims = rows.filter((r) => r.type === "lead");
  if (claims.length) await insertVerifiedLeads(claims, page.id, b.vid);

  // Server-side copies of CTA pixel events, deduplicated by eventID. Event name,
  // value and content come from the published page, never from the payload.
  const candidates = b.e.filter((e) => e.t === "cta" && e.i && e.b && e.l);
  if (candidates.length && page.publishedVersionId && rateLimit(`capi-vid:${b.vid}`, 20, 10 * 60_000).ok) {
    const data = await publishedData(page.publishedVersionId);
    const capiEvents = candidates.flatMap((e) => {
      const ev = data ? ctaEventFromPage(data, e.b!, e.l!) : null;
      return ev
        ? [{ name: ev.name, id: e.i!, time: new Date(now - (e.o ?? 0)), url: b.url ?? null, ip, ua, fbp: b.fbp ?? null, fbc: b.fbc ?? null, visitorId: b.vid, value: ev.value, contentName: ev.contentName }]
        : [];
    });
    if (capiEvents.length) sendCapi(page.brandId, capiEvents, page.pixelOverride);
  }
  return { status: 204 };
}

async function armOfPage(variantId: string, pageId: string): Promise<boolean> {
  return !!(await prisma.experimentVariant.findFirst({ where: { id: variantId, pageId }, select: { id: true } }));
}

async function versionOfPage(versionId: string, pageId: string): Promise<boolean> {
  return !!(await prisma.pageVersion.findFirst({ where: { id: versionId, pageId }, select: { id: true } }));
}

/**
 * "lead" events come from the browser, so they only count when a real (non-spam)
 * lead from this visitor on this page was stored in the last 10 minutes, and at
 * most once per stored lead. Count and insert run under a per-visitor lock so two
 * batches arriving together cannot both claim the same lead.
 */
async function insertVerifiedLeads(claims: EventRow[], pageId: string, visitorId: string): Promise<void> {
  const since = new Date(Date.now() - 10 * 60_000);
  // Event times may be backdated by up to 10 minutes (batch offset), so look back that far too.
  const countedSince = new Date(since.getTime() - 10 * 60_000);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lead:${pageId}:${visitorId}`}))`;
    const stored = await tx.lead.count({ where: { pageId, visitorId, status: { notIn: ["SPAM", "SUSPECT", "PARTIAL"] }, updatedAt: { gte: since } } });
    if (stored === 0) return;
    const counted = await tx.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM analytics.events WHERE page_id = ${pageId} AND visitor_id = ${visitorId} AND type = 'lead' AND ts >= ${countedSince}`;
    const allowed = Math.max(0, stored - Number(counted[0]?.n ?? 0));
    await insertEvents(claims.slice(0, allowed), tx);
  });
}

// Published versions never change, so their data can be cached per process.
const g = globalThis as unknown as { __lpbVersionCache?: Map<string, PageData> };
const versionCache = (g.__lpbVersionCache ??= new Map());

async function publishedData(versionId: string): Promise<PageData | null> {
  const hit = versionCache.get(versionId);
  if (hit) return hit;
  const v = await prisma.pageVersion.findUnique({ where: { id: versionId }, select: { data: true } });
  if (!v) return null;
  const data = v.data as unknown as PageData;
  if (versionCache.size > 200) versionCache.delete(versionCache.keys().next().value!);
  versionCache.set(versionId, data);
  return data;
}
