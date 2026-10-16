import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

// A/B tests (PRD FR-28). Visitors to the control page's URL get one variant,
// kept in a cookie. SMART mode shifts traffic toward the variant most likely to
// win (Thompson sampling on the goal rate) after a warm-up, never below 10%.

export const MIN_VISITORS_PER_VARIANT = 100;
const MIN_SHARE = 0.1;
const STATS_TTL_MS = 5 * 60_000;
const LOOKUP_TTL_MS = 30_000;

export type VariantStat = { variantId: string; pageId: string; label: string; visitors: number; conversions: number };
export type ExperimentResult = {
  stats: VariantStat[];
  allocation: Record<string, number>;
  pBest: Record<string, number>;
  warmingUp: boolean;
};

type RunningExperiment = {
  id: string;
  controlPageId: string;
  goal: string;
  mode: "FIXED" | "SMART";
  startedAt: Date;
  variants: { id: string; pageId: string; label: string; weight: number }[];
};

const g = globalThis as unknown as {
  __lpbExpLookup?: Map<string, { at: number; list: RunningExperiment[] }>;
  __lpbExpStats?: Map<string, { at: number; result: ExperimentResult }>;
};
const lookupCache = (g.__lpbExpLookup ??= new Map());
const statsCache = (g.__lpbExpStats ??= new Map());

export function invalidateExperiments(brandId?: string) {
  if (brandId) lookupCache.delete(brandId);
  else lookupCache.clear();
  statsCache.clear();
}

export async function runningExperiments(brandId: string): Promise<RunningExperiment[]> {
  const hit = lookupCache.get(brandId);
  if (hit && Date.now() - hit.at < LOOKUP_TTL_MS) return hit.list;
  const rows = await prisma.experiment.findMany({
    where: { brandId, status: "RUNNING" },
    include: { variants: { include: { page: { select: { status: true } } } } },
  });
  const list = rows.map((e) => ({
    id: e.id,
    controlPageId: e.controlPageId,
    goal: e.goal,
    mode: e.mode,
    startedAt: e.startedAt ?? e.createdAt,
    // Only variants that are actually live can be served.
    variants: e.variants.filter((v) => v.page.status === "PUBLISHED").map((v) => ({ id: v.id, pageId: v.pageId, label: v.label, weight: v.weight })),
  }));
  lookupCache.set(brandId, { at: Date.now(), list });
  return list;
}

function goalFilter(goal: string) {
  if (goal === "lead") return Prisma.sql`type = 'lead'`;
  if (goal.startsWith("cta:")) return Prisma.sql`type = 'cta' AND label = ${goal.slice(4)}`;
  return Prisma.sql`type = 'cta'`;
}

export async function experimentStats(exp: { id: string; goal: string; startedAt: Date; stoppedAt?: Date | null; variants: { id: string; pageId: string; label: string }[] }): Promise<VariantStat[]> {
  if (exp.variants.length === 0) return [];
  // Only visitors served at the entry URL count (variant_id is set by the tracker for them);
  // direct visits to a variant's own URL, or the same page in another test, are left out.
  const variantIds = exp.variants.map((v) => v.id);
  const until = exp.stoppedAt ?? new Date();
  const rows = await prisma.$queryRaw<{ variant_id: string; visitors: bigint; conversions: bigint }[]>`
    SELECT variant_id,
           count(DISTINCT visitor_id) FILTER (WHERE type = 'pv') AS visitors,
           count(DISTINCT visitor_id) FILTER (WHERE ${goalFilter(exp.goal)}) AS conversions
    FROM analytics.events
    WHERE variant_id IN (${Prisma.join(variantIds)}) AND ts >= ${exp.startedAt} AND ts <= ${until}
    GROUP BY variant_id`;
  return exp.variants.map((v) => {
    const r = rows.find((x) => x.variant_id === v.id);
    return { variantId: v.id, pageId: v.pageId, label: v.label, visitors: Number(r?.visitors ?? 0), conversions: Number(r?.conversions ?? 0) };
  });
}

/* ------------------------------------------------------------- statistics */

function randn(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Marsaglia-Tsang gamma sampler (shape >= 1; boosted for < 1).
function gamma(shape: number): number {
  if (shape < 1) return gamma(shape + 1) * Math.random() ** (1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = randn();
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function beta(a: number, b: number): number {
  const x = gamma(a);
  return x / (x + gamma(b));
}

/** Probability each variant has the highest goal rate (Beta(1+conv, 1+non-conv) posteriors). */
export function probabilityBest(stats: VariantStat[], draws = 4000): Record<string, number> {
  const wins: Record<string, number> = Object.fromEntries(stats.map((s) => [s.variantId, 0]));
  if (stats.length === 0) return wins;
  for (let i = 0; i < draws; i++) {
    let best = "";
    let bestVal = -1;
    for (const s of stats) {
      const val = beta(1 + s.conversions, 1 + Math.max(0, s.visitors - s.conversions));
      if (val > bestVal) {
        bestVal = val;
        best = s.variantId;
      }
    }
    wins[best] += 1;
  }
  for (const k of Object.keys(wins)) wins[k] /= draws;
  return wins;
}

export function allocate(mode: "FIXED" | "SMART", variants: { id: string; weight: number }[], stats: VariantStat[]): { allocation: Record<string, number>; pBest: Record<string, number>; warmingUp: boolean } {
  const pBest = probabilityBest(stats);
  const equal = Object.fromEntries(variants.map((v) => [v.id, 1 / variants.length]));
  if (mode === "FIXED") {
    const total = variants.reduce((t, v) => t + Math.max(0, v.weight), 0) || 1;
    return { allocation: Object.fromEntries(variants.map((v) => [v.id, Math.max(0, v.weight) / total])), pBest, warmingUp: false };
  }
  const warmingUp = stats.some((s) => s.visitors < MIN_VISITORS_PER_VARIANT);
  if (warmingUp) return { allocation: equal, pBest, warmingUp };
  // Shift toward likely winners, keeping every variant at MIN_SHARE or more.
  const floor = Math.min(MIN_SHARE, 1 / variants.length);
  const free = 1 - floor * variants.length;
  const allocation = Object.fromEntries(variants.map((v) => [v.id, floor + free * (pBest[v.id] ?? 0)]));
  return { allocation, pBest, warmingUp };
}

export async function experimentResult(exp: RunningExperiment & { stoppedAt?: Date | null }): Promise<ExperimentResult> {
  const hit = statsCache.get(exp.id);
  if (hit && Date.now() - hit.at < STATS_TTL_MS) return hit.result;
  const stats = await experimentStats(exp);
  const { allocation, pBest, warmingUp } = allocate(exp.mode, exp.variants, stats);
  const result = { stats, allocation, pBest, warmingUp };
  statsCache.set(exp.id, { at: Date.now(), result });
  return result;
}

export function pickVariant(allocation: Record<string, number>): string {
  const entries = Object.entries(allocation);
  let r = Math.random();
  for (const [id, share] of entries) {
    r -= share;
    if (r <= 0) return id;
  }
  return entries[entries.length - 1][0];
}

export const experimentCookie = (experimentId: string) => `lpb_x_${experimentId}`;
