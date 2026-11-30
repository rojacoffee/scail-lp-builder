import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { BASE_CSS } from "@/blocks/base-css";
import { renderBlocks, walkBlocks, type PageData } from "@/blocks/render";
import { DEFAULT_ROOT, googleFontHref, rootStyle, type RootProps } from "@/blocks/root";
import { isImage } from "@/blocks/media";
import { brandPageUrl } from "@/lib/hosts";
import { pixelHeadHtml } from "@/lib/tracking";
import { pagePixels } from "@/lib/capi";
import { purgeHosts } from "@/lib/cloudflare";
import { readOrderWa } from "@/lib/wa-orders";
import { primaryDomain, resolveCustomHost } from "@/lib/domains";
import { escapeHtml, renderToHtml, styleToString } from "@/lib/html";

// Published pages are rendered to a full HTML string (no React runtime on the
// client) and kept in a per-process cache until the next publish (PRD §6.4).

type CacheEntry = { html: string; status: number };
// Next bundles route handlers and server actions separately, so a module-level
// Map would exist once per bundle and invalidation from an action would miss the
// copy used by the page route. Keep one cache per process on globalThis.
const globalCache = globalThis as unknown as { __lpbSiteCache?: Map<string, CacheEntry> };
const cache = (globalCache.__lpbSiteCache ??= new Map<string, CacheEntry>());
const MAX_ENTRIES = 500;

/** Drop a brand's rendered pages here and at the Cloudflare edge. */
export function invalidateBrandCache(brandSlug: string) {
  for (const key of cache.keys()) if (key.startsWith(`${brandSlug}|`)) cache.delete(key);
  void purgeBrandEdge(brandSlug).catch((e) => console.error("edge purge failed", brandSlug, e));
}

async function purgeBrandEdge(brandSlug: string) {
  const brand = await prisma.brand.findUnique({
    where: { slug: brandSlug },
    select: { slug: true, domains: { where: { status: "ACTIVE" }, select: { hostname: true, cfZoneId: true, kind: true } } },
  });
  if (!brand) return;
  // Whole hosts: covers every page, renamed and trashed slugs, and the bare host (home page).
  const base = brandPageUrl(brand.slug, null);
  if (base.startsWith("https://")) await purgeHosts([new URL(base).hostname]);
  // Custom domains live in their own zones; purge is per zone.
  for (const d of brand.domains) {
    // NS domains purge in their own zone; CNAME (SaaS) hostnames are cached under scail.id.
    const zoneId = d.kind === "SAAS" ? process.env.CLOUDFLARE_ZONE_ID : d.cfZoneId;
    if (zoneId) await purgeHosts([d.hostname], zoneId);
  }
}

// Content hash in the runtime URL so a new runtime bypasses every cache at once.
const RUNTIME_SRC = (() => {
  try {
    const file = readFileSync(path.join(process.cwd(), "public/lpb/runtime.js"));
    return `/lpb/runtime.js?v=${createHash("sha256").update(file).digest("hex").slice(0, 10)}`;
  } catch {
    return "/lpb/runtime.js";
  }
})();

/** Smallest variant is plenty for a tab icon; also used as the home-screen icon. */
function faviconTags(root: RootProps): string {
  if (!isImage(root.favicon)) return "";
  const variants = Object.entries(root.favicon.variants ?? {}).sort((a, b) => Number(a[0]) - Number(b[0]));
  const href = variants[0]?.[1] ?? root.favicon.src;
  return `<link rel="icon" href="${escapeHtml(href)}"><link rel="apple-touch-icon" href="${escapeHtml(href)}">`;
}

function absolute(url: string, origin: string): string {
  return /^https?:\/\//.test(url) ? url : `${origin}${url}`;
}

/** Brand subdomain or, when `site` contains a dot, an active custom domain. */
export async function resolveSite(site: string): Promise<{ brandSlug: string; customHost: { hostname: string; homePageId: string | null } | null } | null> {
  if (!site.includes(".")) return { brandSlug: site, customHost: null };
  const resolved = await resolveCustomHost(site);
  return resolved ? { brandSlug: resolved.brandSlug, customHost: { hostname: site, homePageId: resolved.homePageId } } : null;
}

/** Serve a page for a site. `forcePageId` serves another page at this URL (A/B variants). */
export async function renderPublishedPage(site: string, path: string[], forcePageId?: string): Promise<CacheEntry> {
  const resolved = await resolveSite(site);
  if (!resolved) return notFoundPage();
  const { brandSlug, customHost } = resolved;
  // Keys start with the brand slug so invalidateBrandCache covers custom hosts too.
  const key = `${brandSlug}|${customHost?.hostname ?? ""}|${path.join("/")}|${forcePageId ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const entry = await buildPage(brandSlug, path, customHost, forcePageId);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, entry);
  return entry;
}

async function slugOfPage(id: string | null): Promise<string | null> {
  return id ? ((await prisma.page.findUnique({ where: { id }, select: { slug: true } }))?.slug ?? null) : null;
}

async function isPageSlug(brandId: string, pageId: string | null, slug: string | null): Promise<boolean> {
  return !!pageId && !!slug && !!(await prisma.page.findFirst({ where: { id: pageId, brandId, slug }, select: { id: true } }));
}

async function buildPage(
  brandSlug: string,
  path: string[],
  customHost: { hostname: string; homePageId: string | null } | null,
  forcePageId?: string,
  opts: { draft?: boolean } = {},
): Promise<CacheEntry> {
  const brand = await prisma.brand.findUnique({
    where: { slug: brandSlug },
    include: { tracking: true },
  });
  if (!brand || !brand.active) return notFoundPage();

  // Pages live at one level: /{slug}. The bare host serves the brand home page.
  if (path.length > 1) return notFoundPage();
  const page = await prisma.page.findFirst({
    where: forcePageId
      ? { id: forcePageId, brandId: brand.id }
      : path.length === 0
        ? { id: (customHost ? customHost.homePageId ?? brand.homePageId : brand.homePageId) ?? "__none__", brandId: brand.id }
        : { brandId: brand.id, slug: path[0] },
    include: { publishedVersion: true },
  });
  if (opts.draft) {
    if (!page || page.status === "ARCHIVED") return notFoundPage();
  } else if (!page || page.status !== "PUBLISHED" || !page.publishedVersion) return notFoundPage();

  const data = (opts.draft ? page.draftData : page.publishedVersion!.data) as unknown as PageData;
  const root: RootProps = { ...DEFAULT_ROOT, ...((data.root?.props ?? {}) as Partial<RootProps>) };

  let hasSticky = false;
  walkBlocks(data, (b) => {
    if (b.type === "StickyCta") hasSticky = true;
  });

  const body = renderToHtml(renderBlocks(data.content, { isEditing: false, defaultWa: brand.defaultWaNumber, pageId: page.id }));

  const t = brand.tracking;
  const pixels = pixelHeadHtml({
    meta: pagePixels(t?.metaPixelIds ?? [], page.pixelOverride),
    tiktok: pagePixels(t?.tiktokPixelIds ?? [], page.pixelOverride),
    ga4: t?.ga4MeasurementId ?? null,
    clarity: t?.clarityProjectId ?? null,
  });

  const codes = await prisma.customCode.findMany({
    where: { brandId: brand.id, active: true, OR: [{ pageId: null }, { pageId: page.id }] },
    orderBy: [{ pageId: { sort: "asc", nulls: "first" } }, { sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const headCode = codes.filter((c) => c.position === "HEAD").map((c) => c.html).join("\n");
  const bodyCode = codes.filter((c) => c.position === "BODY_END").map((c) => c.html).join("\n");

  const title = root.title || page.title;
  const homeId = customHost ? customHost.homePageId ?? brand.homePageId : brand.homePageId;
  // A/B variants are served at the entry URL, so the entry page is the canonical one.
  const entryPageId = forcePageId ? (path.length === 0 ? homeId : null) : page.id;
  const entrySlug = forcePageId ? path[0] ?? null : page.slug;
  // One canonical address per page across all of the brand's hosts: the primary
  // custom domain when there is one, so several domains do not compete in search.
  const primary = await primaryDomain(brand.id);
  const canonicalHome = primary ? primary.homePageId ?? brand.homePageId : homeId;
  const atHome = entryPageId != null ? entryPageId === canonicalHome : await isPageSlug(brand.id, canonicalHome, entrySlug);
  const canonicalSlug = atHome ? null : entrySlug ?? (await slugOfPage(entryPageId));
  const canonical = primary ? `https://${primary.hostname}/${canonicalSlug ?? ""}` : brandPageUrl(brand.slug, canonicalSlug);
  // Origin comes from configuration, never from request headers, because the HTML is cached.
  const origin = new URL(canonical).origin;
  const font = googleFontHref(root.font);
  const og = isImage(root.ogImage) ? absolute(root.ogImage.variants["1080"] ?? root.ogImage.src, origin) : null;

  const head = [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`,
    `<title>${escapeHtml(title)}</title>`,
    root.description ? `<meta name="description" content="${escapeHtml(root.description)}">` : "",
    page.noindex || opts.draft ? `<meta name="robots" content="noindex, nofollow">` : "",
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    root.description ? `<meta property="og:description" content="${escapeHtml(root.description)}">` : "",
    og ? `<meta property="og:image" content="${escapeHtml(og)}">` : "",
    faviconTags(root),
    `<meta name="twitter:card" content="${og ? "summary_large_image" : "summary"}">`,
    font ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${font}">` : "",
    `<style>${BASE_CSS}</style>`,
    pixels,
    headCode,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!doctype html>
<html lang="id">
<head>
${head}
</head>
${opts.draft ? "<body>" : `<body data-lpb-p="${escapeHtml(page.id)}" data-lpb-v="${escapeHtml(page.publishedVersion!.id)}"${readOrderWa(brand.orderWa).enabled ? ` data-lpb-ow="1"` : ""}>`}
<div class="lpb-page" style="${escapeHtml(styleToString(rootStyle(root, hasSticky) as Record<string, unknown>))}"><div class="lpb-wrap">${body}</div></div>
${bodyCode}
<script src="${RUNTIME_SRC}" defer></script>
</body>
</html>`;

  return { html, status: 200 };
}

/**
 * The saved draft rendered exactly like a live page (pixels, custom code, runtime),
 * for the PageSpeed test of an unpublished draft. Not cached, never indexed, and
 * without the analytics page id, so the test is not counted as a visit.
 */
export async function renderDraftPage(brandSlug: string, pageId: string): Promise<CacheEntry> {
  return buildPage(brandSlug, [], null, pageId, { draft: true });
}

function notFoundPage(): CacheEntry {
  return {
    status: 404,
    html: `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Halaman tidak ditemukan</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#333;background:#f8f9fa}main{text-align:center;padding:24px}</style></head><body><main><h1 style="font-size:20px">Halaman tidak ditemukan</h1><p>Link yang kamu buka mungkin sudah tidak aktif.</p></main></body></html>`,
  };
}

/**
 * A specific version rendered for the dashboard (heatmap, previews): same markup
 * and CSS as the live page, but no pixels, custom code, tracker or runtime, so
 * opening it never counts as a visit or fires ad events. Links are inert.
 */
export async function renderPreviewHtml(versionId: string): Promise<string | null> {
  const version = await prisma.pageVersion.findUnique({
    where: { id: versionId },
    include: { page: { include: { brand: true } } },
  });
  if (!version) return null;
  const data = version.data as unknown as PageData;
  const root: RootProps = { ...DEFAULT_ROOT, ...((data.root?.props ?? {}) as Partial<RootProps>) };
  let hasSticky = false;
  walkBlocks(data, (b) => {
    if (b.type === "StickyCta") hasSticky = true;
  });
  const body = renderToHtml(renderBlocks(data.content, { isEditing: false, defaultWa: version.page.brand.defaultWaNumber, pageId: version.page.id }));
  const font = googleFontHref(root.font);
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(`Preview v${version.version}: ${version.page.title}`)}</title>
${font ? `<link rel="stylesheet" href="${font}">` : ""}
<style>${BASE_CSS}
a,button,input,select,textarea{pointer-events:none}
.lpb-sticky .lpb-sticky-inner{transform:none}
html,body{overflow:hidden}
</style>
</head>
<body>
<div class="lpb-page" style="${escapeHtml(styleToString(rootStyle(root, hasSticky) as Record<string, unknown>))}"><div class="lpb-wrap">${body}</div></div>
</body>
</html>`;
}
