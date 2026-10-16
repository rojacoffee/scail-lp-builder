import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { resolveCustomHost } from "@/lib/domains";
import { EVENT_TYPES, insertEvents, type EventRow } from "./store";
import { sendCapi } from "@/lib/capi";

const short = (n: number) => z.string().max(n).optional();

const BatchSchema = z.object({
  p: z.string().min(1).max(40),
  v: short(40),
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
        /** CTA with a Meta event: pixel eventID, event name, custom flag, value, content name. */
        i: short(80),
        m: z.string().regex(/^[A-Za-z0-9_]{1,50}$/).optional(),
        mc: z.boolean().optional(),
        cv: z.number().min(0).max(1e12).optional(),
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
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "unknown";
  if (!rateLimit(`ev-ip:${ip}`, 120, 60_000).ok) return { status: 429 };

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
    select: { id: true, brandId: true, publishedVersionId: true },
  });
  if (!page) return { status: 404 };
  if (!rateLimit(`ev-page:${page.id}`, 3000, 60_000).ok) return { status: 429 };

  const now = Date.now();
  const country = (req.headers.get("cf-ipcountry") ?? "").slice(0, 2) || null;
  const rows: EventRow[] = b.e.map((e) => ({
    ts: new Date(now - (e.o ?? 0)),
    brandId: page.brandId,
    pageId: page.id,
    versionId: b.v || page.publishedVersionId,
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
  }));
  await insertEvents(rows);

  // Server-side copies of CTA pixel events, deduplicated by eventID.
  const capi = b.e.filter((e) => e.t === "cta" && e.m && e.i);
  if (capi.length) {
    sendCapi(
      page.brandId,
      capi.map((e) => ({
        name: e.m!,
        id: e.i!,
        time: new Date(now - (e.o ?? 0)),
        url: b.url ?? null,
        ip: req.headers.get("cf-connecting-ip"),
        ua,
        fbp: b.fbp ?? null,
        fbc: b.fbc ?? null,
        visitorId: b.vid,
        value: e.cv ?? null,
        contentName: e.cn ?? null,
      })),
    );
  }
  return { status: 204 };
}
