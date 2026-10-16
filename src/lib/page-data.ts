// Validation and inspection of Puck page data before it is stored or published.
import { z } from "zod";
import { actionHasEvent, actionHref, META_TO_TIKTOK, withActionDefaults, type MetaEvent } from "@/blocks/action";
import { BLOCK_RENDERS } from "@/blocks/registry";
import { walkBlocks, type BlockData, type PageData } from "@/blocks/render";

const blockSchema: z.ZodType<BlockData> = z.lazy(() =>
  z.object({
    type: z.string().refine((t) => t in BLOCK_RENDERS, "Block tidak dikenal"),
    props: z.record(z.string(), z.unknown()),
  }),
);

export const pageDataSchema = z.object({
  root: z.object({ props: z.record(z.string(), z.unknown()).optional() }).passthrough().optional(),
  content: z.array(blockSchema).max(300),
  zones: z.record(z.string(), z.array(blockSchema)).optional(),
});

export const EMPTY_PAGE: PageData = { root: { props: {} }, content: [] };

const MAX_JSON_BYTES = 1_500_000;

export function parsePageData(input: unknown): { ok: true; data: PageData } | { ok: false; error: string } {
  const parsed = pageDataSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Format data halaman tidak valid" };
  if (JSON.stringify(parsed.data).length > MAX_JSON_BYTES) return { ok: false, error: "Halaman terlalu besar" };
  return { ok: true, data: parsed.data as PageData };
}

export type TrackingIssue = { blockId: string; blockType: string; label: string; problem: string };

/** Buttons without a destination or without any event, for the publish check (PRD §4.2). */
export function trackingIssues(data: PageData, brandHasPixel: boolean): TrackingIssue[] {
  const issues: TrackingIssue[] = [];
  const check = (blockId: string, blockType: string, label: string, action: unknown, mustLink = true) => {
    const a = (action ?? {}) as Record<string, unknown>;
    if (a.type === "none") return;
    if (mustLink && a.type === "url" && !String(a.url ?? "").trim()) {
      issues.push({ blockId, blockType, label, problem: "Belum ada link tujuan" });
    }
    if (brandHasPixel && !actionHasEvent(a)) {
      issues.push({ blockId, blockType, label, problem: "Belum ada event pixel" });
    }
  };
  walkBlocks(data, (block) => {
    const id = String(block.props.id ?? "");
    const p = block.props as Record<string, unknown>;
    switch (block.type) {
      case "Button":
      case "StickyCta":
        check(id, block.type, String(p.label ?? "Tombol"), p.action);
        break;
      case "ButtonStack":
        for (const b of (p.buttons as Record<string, unknown>[] | undefined) ?? []) check(id, block.type, String(b.label ?? "Tombol"), b.action);
        break;
      case "ProductGrid":
        for (const item of (p.products as Record<string, unknown>[] | undefined) ?? [])
          check(id, block.type, String(item.name ?? "Produk"), item.action);
        break;
      case "Image":
        if (p.clickable) check(id, block.type, String(p.alt || "Gambar"), p.action);
        break;
      case "LeadForm":
        if (brandHasPixel && !p.metaEvent) issues.push({ blockId: id, blockType: block.type, label: String(p.title || "Form"), problem: "Form belum mengirim event pixel" });
        if (p.after === "redirect" && !String(p.redirectUrl ?? "").trim())
          issues.push({ blockId: id, blockType: block.type, label: String(p.title || "Form"), problem: "Link halaman terima kasih belum diisi" });
        break;
    }
  });
  return issues;
}

export type ClickRow = {
  blockId: string;
  blockType: string;
  label: string;
  destination: string | null;
  meta: string | null;
  tiktok: string | null;
  ga4: string | null;
  openInApp: boolean;
  forwardUtm: boolean;
  problems: string[];
};

/** Every clickable element and form on a page with the events it fires (PRD FR-18). */
export function clickInventory(data: PageData, brandHasPixel: boolean, defaultWa: string | null): ClickRow[] {
  const rows: ClickRow[] = [];
  const add = (blockId: string, blockType: string, label: string, raw: unknown) => {
    const a = withActionDefaults(raw as never);
    if (a.type === "none") return;
    const meta = a.metaEvent === "custom" ? a.metaCustomEvent.trim() || null : a.metaEvent || null;
    const tiktok =
      a.tiktokEvent === "auto" ? (a.metaEvent && a.metaEvent !== "custom" ? META_TO_TIKTOK[a.metaEvent as MetaEvent] : null) : a.tiktokEvent || null;
    const destination = actionHref(a, defaultWa) ?? null;
    const problems: string[] = [];
    if (!destination) problems.push("Belum ada tujuan klik");
    if (brandHasPixel && !actionHasEvent(a)) problems.push("Belum ada event pixel");
    rows.push({ blockId, blockType, label, destination, meta, tiktok, ga4: a.ga4Event.trim() || null, openInApp: a.type === "url" && a.openInApp, forwardUtm: a.type === "url" && a.forwardUtm, problems });
  };
  walkBlocks(data, (block) => {
    const id = String(block.props.id ?? "");
    const p = block.props as Record<string, unknown>;
    switch (block.type) {
      case "Button":
      case "StickyCta":
        add(id, block.type, String(p.label ?? "Tombol"), p.action);
        break;
      case "ButtonStack":
        for (const b of (p.buttons as Record<string, unknown>[] | undefined) ?? []) add(id, block.type, String(b.label ?? "Tombol"), b.action);
        break;
      case "ProductGrid":
        for (const item of (p.products as Record<string, unknown>[] | undefined) ?? []) add(id, block.type, String(item.name ?? "Produk"), item.action);
        break;
      case "Image":
        if (p.clickable) add(id, block.type, String(p.alt || "Gambar"), p.action);
        break;
      case "LeadForm": {
        const ev = (p.metaEvent as string) || null;
        rows.push({
          blockId: id,
          blockType: block.type,
          label: `Form: ${String(p.title || "Form lead")}`,
          destination: p.after === "redirect" ? String(p.redirectUrl || "") || null : p.after === "whatsapp" ? "WhatsApp" : "Pesan sukses",
          meta: ev,
          tiktok: ev === "Lead" ? "SubmitForm" : ev,
          ga4: "generate_lead",
          openInApp: false,
          forwardUtm: false,
          problems: brandHasPixel && !ev ? ["Form belum mengirim event pixel"] : [],
        });
        break;
      }
    }
  });
  return rows;
}

export type ServerCtaEvent = { name: string; custom: boolean; value: number | null; contentName: string | null };

/**
 * The Meta event a CTA fires, as defined in the published page, found by block
 * id and analytics label. Clients cannot choose the event, value or name sent
 * to the Conversions API; unknown CTAs resolve to null.
 */
export function ctaEventFromPage(data: PageData, blockId: string, label: string): ServerCtaEvent | null {
  let found: ServerCtaEvent | null = null;
  const consider = (raw: unknown, fallbackLabel: string, contentFallback?: string) => {
    if (found) return;
    const a = withActionDefaults(raw as never);
    if (a.type === "none") return;
    const l = (a.trackingLabel || fallbackLabel || "button").slice(0, 80);
    if (l !== label) return;
    const custom = a.metaEvent === "custom";
    const name = custom ? a.metaCustomEvent.trim() : a.metaEvent;
    if (!name || !/^[A-Za-z0-9_]{1,50}$/.test(name)) return;
    found = {
      name,
      custom,
      value: a.value != null && !Number.isNaN(a.value) ? a.value : null,
      contentName: (a.contentName || contentFallback || "").trim() || null,
    };
  };
  walkBlocks(data, (block) => {
    if (found || String(block.props.id ?? "") !== blockId) return;
    const p = block.props as Record<string, unknown>;
    switch (block.type) {
      case "Button":
      case "StickyCta":
        consider(p.action, String(p.label ?? ""));
        break;
      case "ButtonStack":
        for (const b of (p.buttons as Record<string, unknown>[] | undefined) ?? []) consider(b.action, String(b.label ?? ""));
        break;
      case "ProductGrid": {
        const btn = (p.button ?? {}) as Record<string, unknown>;
        for (const item of (p.products as Record<string, unknown>[] | undefined) ?? [])
          consider(item.action, String(item.buttonLabel || btn.label || "Beli"), String(item.name ?? ""));
        break;
      }
      case "Image":
        if (p.clickable) consider(p.action, String(p.alt || "gambar"));
        break;
    }
  });
  return found;
}
