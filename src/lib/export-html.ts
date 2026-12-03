import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { BASE_CSS } from "@/blocks/base-css";
import { renderBlocks, walkBlocks, type BlockData, type PageData } from "@/blocks/render";
import { SLOT_PROPS } from "@/blocks/registry";
import { DEFAULT_ROOT, googleFontHref, rootStyle, type RootProps } from "@/blocks/root";
import { brandPageUrl } from "@/lib/hosts";
import { escapeHtml, renderToHtml, styleToString } from "@/lib/html";
import { orderFormHtml, orderFormScripts, type OrderFormOptions } from "@/lib/scalev-form";

/**
 * Static HTML of a page for pasting into another site builder (e.g. a Scalev
 * HTML page). Those builders usually only allow images from their own CDN, so
 * every image uses the asset's externalUrl when one is set. No pixels, no
 * analytics: the host page has its own pixel, and the inlined runtime only
 * fires pixel events on clicks (it sends nothing to us without a page id).
 */

// Blocks that need our server (lead inbox, buyer feed) cannot work on another host.
const SERVER_BLOCKS: Record<string, string> = {
  LeadForm: "Form lead tidak ikut, karena datanya dikirim ke server LP builder.",
  SocialProof: "Notifikasi pembeli tidak ikut, karena datanya diambil dari server LP builder.",
};

export type ExportImage = { assetId: string; name: string; preview: string; externalUrl: string | null };
export type ExportResult = { html: string; images: ExportImage[]; warnings: string[] };

/**
 * paste: fragment for Scalev's HTML editor (images must be on Scalev's CDN).
 * scalev: full html_document for the Scalev API, with Scalev's order form at the
 * bottom; images can stay on our host because the page CSP allows it (imgOrigin).
 */
export type ExportOptions =
  | { target: "paste" }
  | { target: "scalev"; form: OrderFormOptions | null; waToOrder: boolean; title: string; description: string };
export type ScalevDocument = ExportResult & { imgOrigin: string; usesFont: boolean };

const WA_HREF = /\shref="https:\/\/(?:wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\/[^"]*"/;

function readRuntime(): string {
  try {
    return readFileSync(path.join(process.cwd(), "public/lpb/runtime.js"), "utf8").replace(/<\/script/gi, "<\\/script");
  } catch {
    return "";
  }
}

function stripServerBlocks(blocks: BlockData[] | undefined, found: Set<string>): BlockData[] {
  if (!Array.isArray(blocks)) return [];
  return blocks
    .filter((b) => {
      if (b && SERVER_BLOCKS[b.type]) {
        found.add(b.type);
        return false;
      }
      return true;
    })
    .map((b) => {
      const slot = SLOT_PROPS[b.type];
      return slot ? { ...b, props: { ...b.props, [slot]: stripServerBlocks(b.props[slot] as BlockData[] | undefined, found) } } : b;
    });
}

/** Every image object ({assetId, variants}) anywhere in the page data. */
function collectImages(value: unknown, out: Map<string, Set<string>>) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const v of value) collectImages(v, out);
    return;
  }
  const o = value as Record<string, unknown>;
  if (typeof o.assetId === "string" && o.variants && typeof o.variants === "object") {
    const urls = out.get(o.assetId) ?? new Set<string>();
    for (const u of Object.values(o.variants as Record<string, unknown>)) if (typeof u === "string") urls.add(u);
    if (typeof o.src === "string") urls.add(o.src);
    out.set(o.assetId, urls);
  }
  for (const v of Object.values(o)) collectImages(v, out);
}

export async function buildExportHtml(brand: { id: string; slug: string; defaultWaNumber: string | null }, data: PageData): Promise<ExportResult>;
export async function buildExportHtml(brand: { id: string; slug: string; defaultWaNumber: string | null }, data: PageData, opts: ExportOptions & { target: "scalev" }): Promise<ScalevDocument>;
export async function buildExportHtml(
  brand: { id: string; slug: string; defaultWaNumber: string | null },
  data: PageData,
  opts: ExportOptions = { target: "paste" },
): Promise<ExportResult | ScalevDocument> {
  const scalev = opts.target === "scalev" ? opts : null;
  const warnings: string[] = [];
  const removed = new Set<string>();
  const content = stripServerBlocks(data.content, removed);
  for (const t of removed) warnings.push(SERVER_BLOCKS[t]);
  const clean: PageData = { ...data, content };

  let hasSticky = false;
  let hasYoutube = false;
  walkBlocks(clean, (b) => {
    if (b.type === "StickyCta") hasSticky = true;
    if (b.type === "Video" && b.props.source !== "mp4") hasYoutube = true;
  });
  if (hasYoutube) warnings.push("Video YouTube bisa diblokir builder lain (Scalev hanya mengizinkan iframe dari domainnya sendiri). Cek setelah ditempel.");

  const root: RootProps = { ...DEFAULT_ROOT, ...((clean.root?.props ?? {}) as Partial<RootProps>) };
  const imageUrls = new Map<string, Set<string>>();
  collectImages(clean, imageUrls);
  const assets = imageUrls.size
    ? await prisma.asset.findMany({ where: { brandId: brand.id, id: { in: [...imageUrls.keys()] } }, select: { id: true, originalName: true, variants: true, externalUrl: true } })
    : [];

  const origin = new URL(brandPageUrl(brand.slug, null)).origin;
  const abs = (u: string) => (u.startsWith("/") ? origin + u : u);
  // Our variant URL -> the replacement on the other platform (or our absolute URL).
  const external = new Map<string, string>();
  const images: ExportImage[] = [];
  for (const a of assets) {
    const v = (a.variants ?? {}) as Record<string, string>;
    const preview = v["480"] ?? Object.values(v)[0] ?? "";
    images.push({ assetId: a.id, name: a.originalName, preview, externalUrl: a.externalUrl });
    if (a.externalUrl) for (const u of imageUrls.get(a.id) ?? []) external.set(u, a.externalUrl);
  }
  const missing = images.filter((i) => !i.externalUrl).length;
  if (missing && !scalev) warnings.push(`${missing} gambar belum punya link di builder tujuan, jadi masih memakai link LP builder. Di Scalev gambar ini akan diblokir.`);

  let body = renderToHtml(renderBlocks(clean.content, { isEditing: false, defaultWa: brand.defaultWaNumber, pageId: "" }));
  // <img>: one external URL replaces the whole responsive set.
  body = body.replace(/<img\b[^>]*>/g, (tag) => {
    const src = tag.match(/\ssrc="([^"]*)"/)?.[1];
    const ext = src ? external.get(src) : undefined;
    if (!ext) return tag;
    return tag.replace(/\ssrc="[^"]*"/, ` src="${escapeHtml(ext)}"`).replace(/\ssrcset="[^"]*"/, "").replace(/\ssizes="[^"]*"/, "");
  });
  // Button icons ship with the app. Scalev refuses embedded (data:) images, so SVG
  // icons go in as inline <svg> markup; PNG icons cannot, and are reported.
  const pngIcons = new Set<string>();
  body = body.replace(/<img\b[^>]*\ssrc="\/lpb\/logo\/([a-z]+-(?:white|color))\.(svg|png)"[^>]*>/g, (tag, name: string, ext: string) => {
    if (ext === "png") {
      pngIcons.add(name.split("-")[0]);
      return tag;
    }
    let svg = "";
    try {
      svg = readFileSync(path.join(process.cwd(), "public/lpb/logo", `${name}.svg`), "utf8");
    } catch {
      return tag;
    }
    const cls = tag.match(/\sclass="([^"]*)"/)?.[1] ?? "lpb-ico";
    return svg
      .replace(/<\?xml[^>]*>\s*/, "")
      .trim()
      .replace(/^<svg\b/, `<svg class="${cls}" aria-hidden="true" focusable="false"`);
  });
  for (const n of pngIcons) warnings.push(`Ikon ${n} berupa gambar PNG, jadi tidak bisa ditanam di HTML. Ganti ikon tombolnya, atau upload ikon itu ke Scalev dan pasang sebagai ikon gambar sendiri.`);
  // Order on Scalev instead of chatting: WhatsApp buttons jump to the order form.
  if (scalev?.form && scalev.waToOrder) {
    let n = 0;
    body = body.replace(/<a\b[^>]*>/g, (tag) => {
      if (!WA_HREF.test(tag)) return tag;
      n++;
      return tag.replace(WA_HREF, ' href="#lpb-order"').replace(/\starget="[^"]*"/, "").replace(/\srel="[^"]*"/, "");
    });
    if (n) warnings.push(`${n} tombol WhatsApp diarahkan ke form order.`);
  }
  const fixUrls = (s: string) => s.replace(/\/lpb-media\/[^"'\s),]+/g, (u) => external.get(u) ?? abs(u)).replace(/(?<![\w.:/-])\/lpb\/logo\//g, `${origin}/lpb/logo/`);
  body = fixUrls(body);
  const pageStyle = fixUrls(escapeHtml(styleToString(rootStyle(root, hasSticky) as Record<string, unknown>)));

  const font = googleFontHref(root.font);
  const runtime = readRuntime();
  if (scalev) {
    const form = scalev.form ? orderFormHtml(scalev.form) : null;
    const doc = [
      `<!doctype html>`,
      `<html lang="id">`,
      `<head>`,
      `<meta charset="utf-8">`,
      `<meta name="viewport" content="width=device-width, initial-scale=1">`,
      `<title>${escapeHtml(scalev.title)}</title>`,
      scalev.description ? `<meta name="description" content="${escapeHtml(scalev.description)}">` : "",
      font ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${font}">` : "",
      `<style>html,body{margin:0;padding:0}${BASE_CSS}${form ? form.css : ""}</style>`,
      `</head>`,
      `<body>`,
      `<!-- Dibuat dengan LP builder Scail. Diubah dari LP builder; edit di Scalev akan tertimpa saat dikirim ulang. -->`,
      `<div class="lpb-page" style="${pageStyle}"><div class="lpb-wrap">${body}${form ? form.html : ""}</div></div>`,
      runtime ? `<script>${runtime}</script>` : "",
      form ? orderFormScripts(scalev.form!) : "",
      `</body>`,
      `</html>`,
    ]
      .filter(Boolean)
      .join("\n");
    return { html: doc, images, warnings, imgOrigin: origin, usesFont: !!font };
  }
  const html = [
    `<!-- Dibuat dengan LP builder Scail. Tempel utuh di halaman HTML; jangan dipotong. -->`,
    font ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${font}">` : "",
    `<style>${BASE_CSS}</style>`,
    `<div class="lpb-page" style="${pageStyle}"><div class="lpb-wrap">${body}</div></div>`,
    runtime ? `<script>${runtime}</script>` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { html, images, warnings };
}
