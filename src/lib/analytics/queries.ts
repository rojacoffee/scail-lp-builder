import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { isCalendarDate } from "@/lib/dates";

// Dashboard queries over analytics.events. All days are WIB calendar days.

export type AnalyticsFilters = {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  version: string | null;
  source: string | null;
  device: "m" | "t" | "d" | null;
};

const MAX_RANGE_DAYS = 366;

/** WIB calendar date, `offsetDays` before today. */
export function wibDate(offsetDays = 0): string {
  return new Date(Date.now() + 7 * 3600_000 - offsetDays * 86400_000).toISOString().slice(0, 10);
}

export function readAnalyticsFilters(sp: Record<string, string | string[] | undefined>, defaultDays = 7): AnalyticsFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const today = wibDate(0);
  const start = wibDate(defaultDays - 1);
  const device = one("device");
  let from = isCalendarDate(one("from")) ? one("from") : start;
  let to = isCalendarDate(one("to")) ? one("to") : today;
  if (from > to) [from, to] = [to, from];
  // Cap the range so a crafted URL cannot make the day loop or queries unbounded.
  const maxFrom = new Date(new Date(`${to}T00:00:00Z`).getTime() - (MAX_RANGE_DAYS - 1) * 86400_000).toISOString().slice(0, 10);
  if (from < maxFrom) from = maxFrom;
  return {
    from,
    to,
    version: one("version").slice(0, 40) || null,
    source: one("source").slice(0, 100) || null,
    device: device === "m" || device === "t" || device === "d" ? device : null,
  };
}

function where(column: "page_id" | "brand_id", id: string, f: AnalyticsFilters) {
  const parts = [
    Prisma.sql`${Prisma.raw(column)} = ${id}`,
    Prisma.sql`ts >= ${new Date(`${f.from}T00:00:00+07:00`)}`,
    Prisma.sql`ts <= ${new Date(`${f.to}T23:59:59.999+07:00`)}`,
  ];
  if (f.version) parts.push(Prisma.sql`version_id = ${f.version}`);
  if (f.source) parts.push(f.source === "(langsung)" ? Prisma.sql`coalesce(utm_source, '') = ''` : Prisma.sql`utm_source = ${f.source}`);
  if (f.device) parts.push(Prisma.sql`device = ${f.device}`);
  return Prisma.join(parts, " AND ");
}

const n = (v: unknown) => Number(v ?? 0);

export type Summary = { visitors: number; sessions: number; pageviews: number; ctaClicks: number; ctaVisitors: number; leads: number; rage: number; dead: number };

export async function pageSummary(pageId: string, f: AnalyticsFilters): Promise<Summary> {
  const [r] = await prisma.$queryRaw<Record<string, bigint>[]>`
    SELECT count(DISTINCT visitor_id) AS visitors,
           count(DISTINCT session_id) AS sessions,
           count(*) FILTER (WHERE type = 'pv') AS pageviews,
           count(*) FILTER (WHERE type = 'cta') AS cta_clicks,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'cta') AS cta_visitors,
           count(*) FILTER (WHERE type = 'lead') AS leads,
           count(*) FILTER (WHERE type = 'rage') AS rage,
           count(*) FILTER (WHERE type = 'dead') AS dead
    FROM analytics.events WHERE ${where("page_id", pageId, f)}`;
  return {
    visitors: n(r?.visitors),
    sessions: n(r?.sessions),
    pageviews: n(r?.pageviews),
    ctaClicks: n(r?.cta_clicks),
    ctaVisitors: n(r?.cta_visitors),
    leads: n(r?.leads),
    rage: n(r?.rage),
    dead: n(r?.dead),
  };
}

export type DayPoint = { day: string; visitors: number; pageviews: number; ctaVisitors: number };

export async function pageDaily(pageId: string, f: AnalyticsFilters): Promise<DayPoint[]> {
  const rows = await prisma.$queryRaw<{ day: string; visitors: bigint; pageviews: bigint; cta_visitors: bigint }[]>`
    SELECT to_char((ts AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
           count(DISTINCT visitor_id) AS visitors,
           count(*) FILTER (WHERE type = 'pv') AS pageviews,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'cta') AS cta_visitors
    FROM analytics.events WHERE ${where("page_id", pageId, f)}
    GROUP BY 1 ORDER BY 1`;
  // Fill empty days so the trend line does not skip them.
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: DayPoint[] = [];
  for (let d = new Date(`${f.from}T00:00:00Z`); d <= new Date(`${f.to}T00:00:00Z`); d = new Date(d.getTime() + 86400_000)) {
    const key = d.toISOString().slice(0, 10);
    const r = byDay.get(key);
    out.push({ day: key, visitors: n(r?.visitors), pageviews: n(r?.pageviews), ctaVisitors: n(r?.cta_visitors) });
  }
  return out;
}

export type CtaRow = { label: string; blockId: string | null; clicks: number; visitors: number };

export async function pageCtas(pageId: string, f: AnalyticsFilters): Promise<CtaRow[]> {
  const rows = await prisma.$queryRaw<{ label: string; block_id: string | null; clicks: bigint; visitors: bigint }[]>`
    SELECT coalesce(nullif(label, ''), '(tanpa nama)') AS label, block_id, count(*) AS clicks, count(DISTINCT visitor_id) AS visitors
    FROM analytics.events WHERE ${where("page_id", pageId, f)} AND type = 'cta'
    GROUP BY 1, 2 ORDER BY clicks DESC LIMIT 100`;
  return rows.map((r) => ({ label: r.label, blockId: r.block_id, clicks: n(r.clicks), visitors: n(r.visitors) }));
}

export type BlockStat = { blockId: string; viewers: number; clicks: number; rage: number; dead: number };

export async function pageBlocks(pageId: string, f: AnalyticsFilters): Promise<Map<string, BlockStat>> {
  const rows = await prisma.$queryRaw<{ block_id: string; viewers: bigint; clicks: bigint; rage: bigint; dead: bigint }[]>`
    SELECT block_id,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'view') AS viewers,
           count(*) FILTER (WHERE type IN ('click', 'cta', 'dead')) AS clicks,
           count(*) FILTER (WHERE type = 'rage') AS rage,
           count(*) FILTER (WHERE type = 'dead') AS dead
    FROM analytics.events WHERE ${where("page_id", pageId, f)} AND block_id IS NOT NULL
    GROUP BY 1`;
  return new Map(rows.map((r) => [r.block_id, { blockId: r.block_id, viewers: n(r.viewers), clicks: n(r.clicks), rage: n(r.rage), dead: n(r.dead) }]));
}

export async function pageScroll(pageId: string, f: AnalyticsFilters): Promise<{ mark: number; visitors: number }[]> {
  const rows = await prisma.$queryRaw<{ mark: number; visitors: bigint }[]>`
    SELECT value AS mark, count(DISTINCT visitor_id) AS visitors
    FROM analytics.events WHERE ${where("page_id", pageId, f)} AND type = 'scroll'
    GROUP BY 1 ORDER BY 1`;
  return [25, 50, 75, 100].map((m) => ({ mark: m, visitors: n(rows.find((r) => Number(r.mark) === m)?.visitors) }));
}

export type GroupRow = { key: string; visitors: number; ctaVisitors: number; leads: number };

export async function pageBy(pageId: string, f: AnalyticsFilters, dim: "version" | "source" | "device"): Promise<GroupRow[]> {
  const col =
    dim === "version" ? Prisma.sql`coalesce(version_id, '')` : dim === "device" ? Prisma.sql`coalesce(device, '')` : Prisma.sql`coalesce(nullif(utm_source, ''), '(langsung)')`;
  const rows = await prisma.$queryRaw<{ key: string; visitors: bigint; cta_visitors: bigint; leads: bigint }[]>`
    SELECT ${col} AS key,
           count(DISTINCT visitor_id) AS visitors,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'cta') AS cta_visitors,
           count(*) FILTER (WHERE type = 'lead') AS leads
    FROM analytics.events WHERE ${where("page_id", pageId, f)}
    GROUP BY 1 ORDER BY visitors DESC LIMIT 50`;
  return rows.map((r) => ({ key: r.key, visitors: n(r.visitors), ctaVisitors: n(r.cta_visitors), leads: n(r.leads) }));
}

export type HeatPoint = { blockId: string; x: number; y: number; type: string };

/** Raw click positions for the heatmap overlay (Phase 4 UI); capped per block. */
export async function pageClicks(pageId: string, f: AnalyticsFilters, device: "m" | "t" | "d"): Promise<HeatPoint[]> {
  const rows = await prisma.$queryRaw<{ block_id: string; x: number; y: number; type: string }[]>`
    SELECT block_id, x, y, type FROM (
      SELECT block_id, x, y, type, row_number() OVER (PARTITION BY block_id ORDER BY ts DESC) AS rn
      FROM analytics.events
      WHERE ${where("page_id", pageId, { ...f, device })} AND type IN ('click', 'cta', 'dead', 'rage') AND x IS NOT NULL AND block_id IS NOT NULL
    ) t WHERE rn <= 2000`;
  return rows.map((r) => ({ blockId: r.block_id, x: Number(r.x), y: Number(r.y), type: r.type }));
}

export type PageOverview = { pageId: string; visitors: number; pageviews: number; ctaVisitors: number; leads: number };

export async function brandOverview(brandId: string, f: AnalyticsFilters): Promise<Map<string, PageOverview>> {
  const rows = await prisma.$queryRaw<{ page_id: string; visitors: bigint; pageviews: bigint; cta_visitors: bigint; leads: bigint }[]>`
    SELECT page_id,
           count(DISTINCT visitor_id) AS visitors,
           count(*) FILTER (WHERE type = 'pv') AS pageviews,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'cta') AS cta_visitors,
           count(*) FILTER (WHERE type = 'lead') AS leads
    FROM analytics.events WHERE ${where("brand_id", brandId, f)}
    GROUP BY 1`;
  return new Map(
    rows.map((r) => [r.page_id, { pageId: r.page_id, visitors: n(r.visitors), pageviews: n(r.pageviews), ctaVisitors: n(r.cta_visitors), leads: n(r.leads) }]),
  );
}

/** Flat rows for CSV export (FR-26). */
export async function pageDailyExport(pageId: string, f: AnalyticsFilters) {
  return prisma.$queryRaw<{ day: string; visitors: bigint; pageviews: bigint; cta_clicks: bigint; cta_visitors: bigint; leads: bigint; rage: bigint; dead: bigint }[]>`
    SELECT to_char((ts AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
           count(DISTINCT visitor_id) AS visitors,
           count(*) FILTER (WHERE type = 'pv') AS pageviews,
           count(*) FILTER (WHERE type = 'cta') AS cta_clicks,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'cta') AS cta_visitors,
           count(*) FILTER (WHERE type = 'lead') AS leads,
           count(*) FILTER (WHERE type = 'rage') AS rage,
           count(*) FILTER (WHERE type = 'dead') AS dead
    FROM analytics.events WHERE ${where("page_id", pageId, f)}
    GROUP BY 1 ORDER BY 1`;
}

export type VitalRow = { metric: string; device: "m" | "d"; p75: number; samples: number };

/**
 * 75th percentile of each Web Vital from real visits (Google's yardstick), phone
 * vs desktop+tablet. CLS comes back as the real score (stored × 1000).
 */
export async function pageVitals(pageId: string, f: AnalyticsFilters): Promise<VitalRow[]> {
  const rows = await prisma.$queryRaw<{ metric: string; dev: string; p75: number; samples: bigint }[]>`
    SELECT label AS metric,
           CASE WHEN device = 'm' THEN 'm' ELSE 'd' END AS dev,
           percentile_cont(0.75) WITHIN GROUP (ORDER BY value) AS p75,
           count(*) AS samples
    FROM analytics.events
    WHERE ${where("page_id", pageId, { ...f, device: null })} AND type = 'vital' AND value IS NOT NULL
    GROUP BY 1, 2`;
  return rows.map((r) => ({
    metric: r.metric,
    device: r.dev === "m" ? "m" : "d",
    p75: r.metric === "CLS" ? Math.round(Number(r.p75)) / 1000 : Math.round(Number(r.p75)),
    samples: Number(r.samples),
  }));
}
