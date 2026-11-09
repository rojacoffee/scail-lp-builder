import "server-only";
import { prisma } from "@/lib/prisma";
import { withActionDefaults } from "@/blocks/action";
import { describeBlock } from "@/blocks/describe";
import type { BlockData, PageData } from "@/blocks/render";
import { pageBlocks, pageBy, pageCtas, pageScroll, pageSummary, type AnalyticsFilters } from "@/lib/analytics/queries";

// Compact, factual context for the optimizer. Every number here comes from the
// tracker; the model is told to cite these and nothing else.

const clip = (s: unknown, n = 160) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const host = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url.slice(0, 40);
  }
};
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

function actionSummary(raw: unknown) {
  const a = withActionDefaults(raw as never);
  if (a.type === "none") return null;
  return {
    goes_to: a.type === "url" ? (a.url ? host(a.url) : "(kosong)") : a.type === "whatsapp" ? "whatsapp" : a.type,
    meta_event: a.metaEvent === "custom" ? a.metaCustomEvent || null : a.metaEvent || null,
  };
}

function blockFacts(b: BlockData) {
  const p = b.props as Record<string, unknown>;
  switch (b.type) {
    case "Image":
      return { has_image: !!(p.image as { src?: string } | null)?.src, alt: clip(p.alt, 80), clickable: !!p.clickable, action: p.clickable ? actionSummary(p.action) : null };
    case "Button":
    case "StickyCta":
      return { label: clip(p.label, 80), sub_label: clip(p.subLabel, 80), action: actionSummary(p.action) };
    case "ButtonStack":
      return { buttons: ((p.buttons as Record<string, unknown>[]) ?? []).map((x, i) => ({ index: i, label: clip(x.label, 60), action: actionSummary(x.action) })) };
    case "ProductGrid":
      return {
        button_label: clip((p.button as Record<string, unknown> | undefined)?.label, 40),
        products: ((p.products as Record<string, unknown>[]) ?? []).slice(0, 12).map((x, i) => ({ index: i, name: clip(x.name, 60), price: clip(x.price, 30), has_image: !!(x.image as { src?: string } | null)?.src, action: actionSummary(x.action) })),
      };
    case "Gallery":
      return {
        mode: p.mode === "slideshow" || p.mode === "grid" ? p.mode : "carousel",
        images: ((p.items as Record<string, unknown>[]) ?? []).slice(0, 12).map((x, i) => ({ index: i, alt: clip(x.alt, 60), has_image: !!(x.image as { src?: string } | null)?.src, action: actionSummary(x.action) })),
      };
    case "Heading":
    case "Text":
      return { text: clip(p.text, 220) };
    case "LeadForm":
      return { title: clip(p.title, 80), fields: ((p.fields as unknown[]) ?? []).length, after_submit: p.after, meta_event: p.metaEvent || null };
    case "Testimonial":
      return { layout: p.layout, items: ((p.items as Record<string, unknown>[]) ?? []).slice(0, 12).map((x, i) => ({ index: i, name: clip(x.name, 40), rating: x.rating, text: clip(x.text, 120), has_image: !!(x.image as { src?: string } | null)?.src })) };
    case "Faq":
      return { questions: ((p.items as Record<string, unknown>[]) ?? []).slice(0, 15).map((x) => clip(x.q, 100)) };
    case "Countdown":
      return { ends_at: p.endsAt || null };
    default:
      return {};
  }
}

export async function buildOptimizerContext(pageId: string, f: AnalyticsFilters) {
  const page = await prisma.page.findUniqueOrThrow({
    where: { id: pageId },
    include: { brand: { include: { tracking: true } }, publishedVersion: true },
  });
  const version = page.publishedVersion;
  const data = (version?.data ?? page.draftData) as unknown as PageData;
  const filters = { ...f, version: version?.id ?? null };

  const [summary, blocks, ctas, scroll, sources, devices] = await Promise.all([
    pageSummary(page.id, filters),
    pageBlocks(page.id, filters),
    pageCtas(page.id, filters),
    pageScroll(page.id, filters),
    pageBy(page.id, filters, "source"),
    pageBy(page.id, filters, "device"),
  ]);
  const v = summary.visitors;

  const structure = (data.content ?? []).map((b, index) => {
    const s = blocks.get(String(b.props.id ?? ""));
    return {
      index,
      block_id: String(b.props.id ?? ""),
      type: b.type,
      label: describeBlock(b),
      facts: blockFacts(b),
      metrics: s
        ? { seen_by_pct: pct(s.viewers, v), clicks: s.clicks, rage_clicks: s.rage, dead_clicks: s.dead }
        : { seen_by_pct: v ? 0 : null, clicks: 0, rage_clicks: 0, dead_clicks: 0 },
    };
  });

  return {
    brand: {
      name: page.brand.name,
      strategy_playbook: page.brand.playbook?.trim() || "(belum diisi)",
      pixels: { meta: page.brand.tracking?.metaPixelIds.length ?? 0, tiktok: page.brand.tracking?.tiktokPixelIds.length ?? 0 },
    },
    page: { title: page.title, slug: page.slug, live_version: version?.version ?? null, is_live: page.status === "PUBLISHED" },
    period: { from: f.from, to: f.to },
    totals: {
      visitors: v,
      sessions: summary.sessions,
      pageviews: summary.pageviews,
      cta_ctr_pct: pct(summary.ctaVisitors, v),
      leads: summary.leads,
      lead_rate_pct: pct(summary.leads, v),
      rage_clicks: summary.rage,
      dead_clicks: summary.dead,
    },
    scroll_reach_pct: Object.fromEntries(scroll.map((s) => [`${s.mark}%`, pct(s.visitors, v)])),
    cta_buttons: ctas.slice(0, 20).map((c) => ({ label: c.label, block_id: c.blockId, ctr_pct: pct(c.visitors, v), clicks: c.clicks })),
    by_source: sources.slice(0, 8).map((r) => ({ source: r.key, visitors: r.visitors, cta_ctr_pct: pct(r.ctaVisitors, r.visitors) })),
    by_device: devices.map((r) => ({ device: { m: "hp", t: "tablet", d: "desktop" }[r.key] ?? r.key, visitors: r.visitors, cta_ctr_pct: pct(r.ctaVisitors, r.visitors) })),
    blocks_in_order: structure,
  };
}

export type OptimizerContext = Awaited<ReturnType<typeof buildOptimizerContext>>;
