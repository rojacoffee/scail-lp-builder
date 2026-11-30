import { renderDraftPage, renderPublishedPage, resolveSite } from "@/lib/site";
import { readDraftSpeedToken } from "@/lib/pagespeed";
import { resolveCustomHost } from "@/lib/domains";
import { prisma } from "@/lib/prisma";
import { experimentCookie, experimentResult, pickVariant, runningExperiments } from "@/lib/experiments";
import { readSubmission, submitLead } from "@/lib/leads";
import { ingestBatch } from "@/lib/analytics/ingest";
import { clientIp } from "@/lib/request-ip";
import { escapeHtml } from "@/lib/html";
import { readBodyLimited } from "@/lib/body";
import { socialProofFeed } from "@/lib/social-proof-feed";
import { recordWaClick } from "@/lib/wa-orders";

// Reached only through proxy.ts rewrites from brand hosts ({brand}.scail.id).
/** If the URL is the entry of a running A/B test, choose (or recall) the visitor's variant. */
async function experimentVariant(req: Request, site: string, segments: string[]) {
  if (segments.length > 1) return null;
  const resolved = await resolveSite(site);
  if (!resolved) return null;
  const brand = await prisma.brand.findUnique({ where: { slug: resolved.brandSlug }, select: { id: true, homePageId: true } });
  if (!brand) return null;
  const experiments = await runningExperiments(brand.id);
  if (experiments.length === 0) return null;

  const entryPageId =
    segments.length === 0
      ? ((resolved.customHost ? resolved.customHost.homePageId ?? brand.homePageId : brand.homePageId) ?? null)
      : ((await prisma.page.findUnique({ where: { brandId_slug: { brandId: brand.id, slug: segments[0] } }, select: { id: true } }))?.id ?? null);
  const exp = experiments.find((e) => e.controlPageId === entryPageId && e.variants.length >= 2);
  if (!exp) return null;

  const cookieName = experimentCookie(exp.id);
  const existing = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|; )${cookieName}=([^;]+)`))?.[1];
  const kept = exp.variants.find((v) => v.id === existing);
  if (kept) return { pageId: kept.pageId, variantId: kept.id, setCookie: null };
  const { allocation } = await experimentResult(exp);
  const variantId = pickVariant(allocation);
  const variant = exp.variants.find((v) => v.id === variantId) ?? exp.variants[0];
  return { pageId: variant.pageId, variantId: variant.id, setCookie: `${cookieName}=${variant.id}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax; Secure` };
}

export async function GET(req: Request, ctx: RouteContext<"/site-render/[brand]/[[...path]]">) {
  const { brand, path } = await ctx.params;
  const segments = (path ?? []).map((s) => decodeURIComponent(s).toLowerCase());

  if (segments.length === 1 && segments[0] === "robots.txt") {
    return new Response(`User-agent: *\nAllow: /\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const site = brand.toLowerCase();
  // Temporary link to a saved draft, for the PageSpeed test (signed, 15 minutes).
  if (segments.length === 2 && segments[0] === "__lpb-speed") {
    const pageId = readDraftSpeedToken((path ?? [])[1] ?? "");
    const resolved = pageId ? await resolveSite(site) : null;
    const owner = pageId && resolved ? await prisma.page.findFirst({ where: { id: pageId, brand: { slug: resolved.brandSlug } }, select: { id: true } }) : null;
    if (!owner || !resolved) return new Response("Link tes sudah tidak berlaku", { status: 404, headers: { "Cache-Control": "no-store" } });
    const draft = await renderDraftPage(resolved.brandSlug, owner.id);
    return new Response(draft.html, { status: draft.status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  }
  if (segments.length === 1 && segments[0] === "lpb-sp") {
    const url = new URL(req.url);
    const feed = await socialProofFeed(site, url.searchParams.get("p") ?? "", url.searchParams.get("b") ?? "", clientIp(req.headers));
    return Response.json(feed.body, {
      status: feed.status,
      headers: { "Cache-Control": feed.status === 200 ? "public, max-age=60, s-maxage=120" : "no-store", "X-Robots-Tag": "noindex" },
    });
  }
  // www.<domain> that is not registered itself follows its apex (nameserver
  // mode; the zone's edge redirect rule normally answers before this).
  if (site.startsWith("www.") && !(await resolveCustomHost(site)) && (await resolveCustomHost(site.slice(4)))) {
    // req.url carries the rewritten /site-render path; rebuild the visitor's path from the segments.
    const rest = (path ?? []).join("/");
    return new Response(null, {
      status: 301,
      headers: { Location: `https://${site.slice(4)}/${rest}${new URL(req.url).search}`, "Cache-Control": "public, max-age=3600" },
    });
  }
  const variant = await experimentVariant(req, site, segments);
  const rendered = await renderPublishedPage(site, segments, variant?.pageId);
  const { status } = rendered;
  // Mark the experiment arm so the tracker counts only visitors who entered through the test.
  const html = variant && status === 200 ? rendered.html.replace("<body data-lpb-p=", `<body data-lpb-x="${escapeHtml(variant.variantId)}" data-lpb-p=`) : rendered.html;
  const headers: Record<string, string> = {
    "Content-Type": "text/html; charset=utf-8",
    // Cloudflare edge cache; publish purges it (PRD §6.4). A/B entry URLs differ
    // per visitor, so they are never cached at the edge.
    "Cache-Control": variant
      ? "private, no-store"
      : status === 200
        ? "public, max-age=0, s-maxage=300, stale-while-revalidate=60"
        : "public, max-age=0, s-maxage=30",
  };
  if (variant?.setCookie) headers["Set-Cookie"] = variant.setCookie;
  return new Response(html, { status, headers });
}

// Lead form submissions: POST /lpb-lead on a brand host (PRD §7.5).
export async function POST(req: Request, ctx: RouteContext<"/site-render/[brand]/[[...path]]">) {
  const { brand, path } = await ctx.params;
  const route = (path ?? []).join("/");
  if (route === "lpb-e") {
    // Analytics beacon (sendBeacon posts text/plain to avoid a CORS preflight).
    const read = await readBodyLimited(req, 32_000);
    if ("error" in read) return new Response(null, { status: read.error });
    const text = read.text;
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return new Response(null, { status: 400 });
    }
    const { status } = await ingestBatch(brand.toLowerCase(), req, body);
    return new Response(null, { status });
  }
  if (route === "lpb-wa") {
    // Order WA click beacon (sendBeacon posts text/plain).
    const read = await readBodyLimited(req, 2_000);
    if ("error" in read) return new Response(null, { status: read.error });
    let body: unknown;
    try {
      body = JSON.parse(read.text);
    } catch {
      return new Response(null, { status: 400 });
    }
    return new Response(null, { status: await recordWaClick(brand.toLowerCase(), req, body) });
  }
  if (route !== "lpb-lead") return new Response("Not found", { status: 404 });

  const isJson = (req.headers.get("content-type") ?? "").includes("application/json");
  // A lead form is a few short fields: cap the body before parsing it.
  const read = await readBodyLimited(req, 16_000);
  if ("error" in read) return new Response(read.error === 413 ? "Payload too large" : "Bad request", { status: read.error });
  const raw = read.text;
  let body: FormData | Record<string, unknown>;
  try {
    if (isJson) {
      body = JSON.parse(raw) as Record<string, unknown>;
      if (!body || typeof body !== "object" || Array.isArray(body)) return new Response("Bad request", { status: 400 });
    } else {
      // No-JavaScript fallback posts a urlencoded form.
      body = new FormData();
      for (const [k, v] of new URLSearchParams(raw)) body.append(k, v);
    }
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const result = await submitLead(brand.toLowerCase(), clientIp(req.headers), readSubmission(body), req.headers.get("user-agent"));

  if (isJson) {
    return Response.json(result.ok ? result : { ok: false, error: result.error }, { status: result.ok ? 200 : result.status });
  }
  // No-JavaScript fallback: follow the form's "after" setting or show a small page.
  if (result.ok && result.redirect) return Response.redirect(result.redirect, 303);
  const message = result.ok ? result.message : result.error;
  return new Response(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${result.ok ? "Terkirim" : "Gagal"}</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8f9fa;color:#222}main{max-width:420px;padding:24px;text-align:center}a{color:#0b2540}</style></head><body><main><p>${escapeHtml(message)}</p><p><a href="javascript:history.back()">Kembali</a></p></main></body></html>`,
    { status: result.ok ? 200 : result.status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}
