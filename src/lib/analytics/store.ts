import "server-only";
import { prisma } from "@/lib/prisma";

// Raw analytics events live in their own Postgres schema, outside Prisma's
// control (Prisma cannot model partitioned tables and would try to drop them).
// Monthly range partitions; a DEFAULT partition catches anything outside them.
// No IP addresses are stored (PRD NFR-09).

/** "vital" = Web Vitals timing from a real visit: label = LCP|INP|CLS|FCP|TTFB, value = ms (CLS × 1000). */
export const EVENT_TYPES = ["pv", "click", "cta", "rage", "dead", "scroll", "view", "lead", "vital"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export type EventRow = {
  ts: Date;
  brandId: string;
  pageId: string;
  versionId: string | null;
  visitorId: string;
  sessionId: string;
  type: EventType;
  blockId: string | null;
  label: string | null;
  value: number | null;
  x: number | null;
  y: number | null;
  device: string | null;
  vw: number | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  refHost: string | null;
  country: string | null;
  variantId?: string | null;
};

const RETENTION_MONTHS = 13;

function monthStart(d: Date, offset = 0): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const partName = (d: Date) => `events_${d.getUTCFullYear()}_${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** Idempotent: schema, parent table, indexes, partitions for last/this/next 2 months, retention. */
export async function ensureAnalytics(now = new Date()): Promise<void> {
  await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS analytics`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS analytics.events (
      id bigserial,
      ts timestamptz NOT NULL DEFAULT now(),
      brand_id text NOT NULL,
      page_id text NOT NULL,
      version_id text,
      visitor_id text NOT NULL,
      session_id text NOT NULL,
      type text NOT NULL,
      block_id text,
      label text,
      value integer,
      x real,
      y real,
      device text,
      vw integer,
      utm_source text,
      utm_medium text,
      utm_campaign text,
      utm_content text,
      ref_host text,
      country text,
      PRIMARY KEY (id, ts)
    ) PARTITION BY RANGE (ts)`);
  // A/B arm the visitor was served at the experiment's entry URL (null for direct visits).
  await prisma.$executeRawUnsafe(`ALTER TABLE analytics.events ADD COLUMN IF NOT EXISTS variant_id text`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS events_page_ts ON analytics.events (page_id, ts)`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS events_variant_ts ON analytics.events (variant_id, ts) WHERE variant_id IS NOT NULL`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS events_brand_ts ON analytics.events (brand_id, ts)`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS analytics.events_default PARTITION OF analytics.events DEFAULT`);
  // All-time unique visitors per page. Never pruned (raw events are), so lifetime
  // totals survive retention. One small row per visitor per page.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS analytics.page_visitors (
      page_id text NOT NULL,
      visitor_id text NOT NULL,
      first_seen timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (page_id, visitor_id)
    )`);
  // Backfill once from raw events (idempotent).
  await prisma.$executeRawUnsafe(`
    INSERT INTO analytics.page_visitors (page_id, visitor_id, first_seen)
    SELECT page_id, visitor_id, min(ts) FROM analytics.events WHERE type = 'pv' GROUP BY 1, 2
    ON CONFLICT DO NOTHING`);
  // All-time page views per page, also never pruned. Backfilled from raw events only
  // when the table is first created, so restarts cannot count anything twice.
  const [{ exists }] = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(
    `SELECT to_regclass('analytics.page_views') IS NOT NULL AS exists`,
  );
  if (!exists) {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`CREATE TABLE analytics.page_views (page_id text PRIMARY KEY, views bigint NOT NULL DEFAULT 0)`),
      prisma.$executeRawUnsafe(`INSERT INTO analytics.page_views (page_id, views) SELECT page_id, count(*) FROM analytics.events WHERE type = 'pv' GROUP BY 1`),
    ]);
  }
  for (let i = -1; i <= 2; i++) {
    const from = monthStart(now, i);
    const to = monthStart(now, i + 1);
    // Names and bounds come from Date math, never from input.
    await prisma
      .$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS analytics.${partName(from)} PARTITION OF analytics.events FOR VALUES FROM ('${ymd(from)}') TO ('${ymd(to)}')`,
      )
      .catch((e: unknown) => console.error("analytics partition create failed", partName(from), e));
  }
  // Retention: drop monthly partitions older than RETENTION_MONTHS.
  const cutoff = monthStart(now, -RETENTION_MONTHS);
  const parts = await prisma.$queryRawUnsafe<{ name: string }[]>(
    `SELECT c.relname AS name FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid JOIN pg_class p ON p.oid = i.inhparent
     JOIN pg_namespace n ON n.oid = p.relnamespace WHERE n.nspname = 'analytics' AND p.relname = 'events'`,
  );
  for (const { name } of parts) {
    const m = name.match(/^events_(\d{4})_(\d{2})$/);
    if (m && Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) < cutoff.getTime()) {
      await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS analytics.${name}`);
    }
  }
}

/** Lifetime page views per page (survives event retention). */
export async function lifetimePageViews(pageIds: string[]): Promise<Map<string, number>> {
  if (pageIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<{ page_id: string; views: bigint }[]>`
    SELECT page_id, views FROM analytics.page_views WHERE page_id = ANY(${pageIds}::text[])`;
  return new Map(rows.map((r) => [r.page_id, Number(r.views)]));
}

/** Lifetime unique visitors per page (survives event retention). */
export async function lifetimeVisitors(pageIds: string[]): Promise<Map<string, number>> {
  if (pageIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<{ page_id: string; n: bigint }[]>`
    SELECT page_id, count(*) AS n FROM analytics.page_visitors WHERE page_id = ANY(${pageIds}::text[]) GROUP BY 1`;
  return new Map(rows.map((r) => [r.page_id, Number(r.n)]));
}

/** One multi-row insert per batch via UNNEST of column arrays. */
type Db = Pick<typeof prisma, "$executeRaw">;

export async function insertEvents(rows: EventRow[], db: Db = prisma): Promise<void> {
  if (rows.length === 0) return;
  const col = <K extends keyof EventRow>(k: K) => rows.map((r) => r[k]);
  await db.$executeRaw`
    INSERT INTO analytics.events
      (ts, brand_id, page_id, version_id, visitor_id, session_id, type, block_id, label, value, x, y, device, vw,
       utm_source, utm_medium, utm_campaign, utm_content, ref_host, country, variant_id)
    SELECT * FROM unnest(
      ${col("ts")}::timestamptz[], ${col("brandId")}::text[], ${col("pageId")}::text[], ${col("versionId")}::text[],
      ${col("visitorId")}::text[], ${col("sessionId")}::text[], ${col("type")}::text[], ${col("blockId")}::text[],
      ${col("label")}::text[], ${col("value")}::int[], ${col("x")}::real[], ${col("y")}::real[], ${col("device")}::text[],
      ${col("vw")}::int[], ${col("utmSource")}::text[], ${col("utmMedium")}::text[], ${col("utmCampaign")}::text[],
      ${col("utmContent")}::text[], ${col("refHost")}::text[], ${col("country")}::text[], ${col("variantId")}::text[]
    )`;
  const pv = rows.filter((r) => r.type === "pv");
  if (pv.length) {
    await db.$executeRaw`
      INSERT INTO analytics.page_visitors (page_id, visitor_id, first_seen)
      SELECT * FROM unnest(${pv.map((r) => r.pageId)}::text[], ${pv.map((r) => r.visitorId)}::text[], ${pv.map((r) => r.ts)}::timestamptz[])
      ON CONFLICT DO NOTHING`;
    const perPage = new Map<string, number>();
    for (const r of pv) perPage.set(r.pageId, (perPage.get(r.pageId) ?? 0) + 1);
    await db.$executeRaw`
      INSERT INTO analytics.page_views (page_id, views)
      SELECT * FROM unnest(${[...perPage.keys()]}::text[], ${[...perPage.values()]}::bigint[])
      ON CONFLICT (page_id) DO UPDATE SET views = analytics.page_views.views + EXCLUDED.views`;
  }
}
