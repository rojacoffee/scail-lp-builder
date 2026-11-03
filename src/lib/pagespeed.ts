import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { brandPageUrl } from "@/lib/hosts";

// Lab speed test through Google PageSpeed Insights (Lighthouse, mobile).
// PAGESPEED_API_KEY raises the quota (25k tests/day); without it Google's
// shared anonymous quota often answers 429.

export const SPEED_TESTS_PER_BRAND_PER_DAY = 30;
const DRAFT_LINK_TTL_MS = 15 * 60_000;

/* ------------------------------------------- temporary public link to a draft */

function draftSig(pageId: string, exp: number): string {
  return createHmac("sha256", `speed:${process.env.SECRET_KEY ?? ""}`).update(`${pageId}.${exp}`).digest("base64url").slice(0, 24);
}

/** Path segment for /__lpb-speed/<token> on the brand host, valid 15 minutes. */
export function draftSpeedToken(pageId: string): string {
  const exp = Date.now() + DRAFT_LINK_TTL_MS;
  return `${pageId}.${exp.toString(36)}.${draftSig(pageId, exp)}`;
}

export function readDraftSpeedToken(token: string): string | null {
  const [pageId, expRaw, sig] = token.split(".");
  const exp = parseInt(expRaw ?? "", 36);
  if (!pageId || !sig || !Number.isFinite(exp) || exp < Date.now()) return null;
  const want = Buffer.from(draftSig(pageId, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? pageId : null;
}

/* ------------------------------------------------------------------ the test */

type Audit = { numericValue?: number; title?: string; details?: { type?: string; overallSavingsMs?: number } };

export type SpeedResult = {
  score: number | null;
  lcpMs: number | null;
  fcpMs: number | null;
  tbtMs: number | null;
  cls: number | null;
  siMs: number | null;
  opportunities: { id: string; title: string; savingsMs: number }[];
};

export async function runPageSpeed(url: string): Promise<SpeedResult | { error: string }> {
  const q = new URLSearchParams({ url, strategy: "mobile", category: "performance", locale: "id" });
  const key = process.env.PAGESPEED_API_KEY;
  if (key) q.set("key", key);
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { signal: AbortSignal.timeout(120_000), cache: "no-store" });
  } catch {
    return { error: "Google PageSpeed tidak menjawab dalam 2 menit. Coba lagi." };
  }
  const json = (await res.json().catch(() => null)) as { error?: { message?: string; code?: number }; lighthouseResult?: { categories?: { performance?: { score?: number } }; audits?: Record<string, Audit>; runtimeError?: { message?: string } } } | null;
  if (!res.ok || !json?.lighthouseResult) {
    if (res.status === 429) return { error: key ? "Kuota Google PageSpeed habis untuk hari ini." : "Kuota Google PageSpeed (tanpa API key) sedang penuh. Coba lagi beberapa menit, atau pasang PAGESPEED_API_KEY." };
    return { error: `Google PageSpeed gagal: ${json?.error?.message?.slice(0, 200) ?? `HTTP ${res.status}`}` };
  }
  const lr = json.lighthouseResult;
  if (lr.runtimeError?.message) return { error: `Halaman tidak bisa dites: ${lr.runtimeError.message.slice(0, 200)}` };
  const a = lr.audits ?? {};
  const num = (id: string) => (typeof a[id]?.numericValue === "number" ? a[id]!.numericValue! : null);
  const ms = (id: string) => {
    const v = num(id);
    return v === null ? null : Math.round(v);
  };
  const opportunities = Object.entries(a)
    .filter(([, v]) => v.details?.type === "opportunity" && (v.details.overallSavingsMs ?? 0) >= 100)
    .map(([id, v]) => ({ id, title: (v.title ?? id).slice(0, 160), savingsMs: Math.round(v.details!.overallSavingsMs!) }))
    .sort((x, y) => y.savingsMs - x.savingsMs)
    .slice(0, 6);
  const score = lr.categories?.performance?.score;
  return {
    score: typeof score === "number" ? Math.round(score * 100) : null,
    lcpMs: ms("largest-contentful-paint"),
    fcpMs: ms("first-contentful-paint"),
    tbtMs: ms("total-blocking-time"),
    cls: num("cumulative-layout-shift") === null ? null : Math.round(num("cumulative-layout-shift")! * 1000) / 1000,
    siMs: ms("speed-index"),
    opportunities,
  };
}

/** Public URL of the live page on the brand's canonical host (primary domain if any). */
export async function liveUrlOf(pageId: string): Promise<string | null> {
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: { include: { domains: { where: { status: "ACTIVE" } } } } } });
  if (!page || page.status !== "PUBLISHED") return null;
  const primary = page.brand.domains.find((d) => d.isPrimary) ?? null;
  const isHome = (primary?.homePageId ?? page.brand.homePageId) === page.id;
  return primary ? `https://${primary.hostname}/${isHome ? "" : page.slug}` : brandPageUrl(page.brand.slug, isHome ? null : page.slug);
}
