// Validation and inspection of Puck page data before it is stored or published.
import { z } from "zod";
import { actionHasEvent, actionHref, galleryItemLabel, META_TO_TIKTOK, productImageLabel, withActionDefaults, type MetaEvent } from "@/blocks/action";
import { BLOCK_RENDERS, SLOT_PROPS } from "@/blocks/registry";
import { BLOCK_DEFAULTS } from "@/blocks/defaults";
import { DEFAULT_ROOT } from "@/blocks/root";
import { walkBlocks, type BlockData, type PageData } from "@/blocks/render";

const MAX_BLOCKS = 500;
// Sections hold blocks, but a Section may not contain another Section (editor rule too).
const MAX_DEPTH = 2;

const shallowBlock = z.object({
  // Own keys only: "toString" or "constructor" are not blocks.
  type: z.string().refine((t) => Object.hasOwn(BLOCK_RENDERS, t), "Block tidak dikenal"),
  props: z.record(z.string(), z.unknown()),
});

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Props must have the same kind of value as the block's defaults (text stays
 * text, lists stay lists, images/actions are objects or null), recursively into
 * list items and nested objects. Unknown keys are left alone. Returns the path
 * of the first mismatch, or null.
 */
function propShapeError(value: Record<string, unknown>, template: Record<string, unknown>, path: string): string | null {
  for (const [key, want] of Object.entries(template)) {
    if (!Object.hasOwn(value, key)) continue;
    const got = value[key];
    const at = `${path}.${key}`;
    if (got === undefined) continue;
    if (want === null) {
      // null defaults are optional objects (images) or optional numbers (action.value).
      if (got !== null && !isPlainObject(got) && !(typeof got === "number" && Number.isFinite(got))) return at;
    } else if (Array.isArray(want)) {
      if (!Array.isArray(got)) return at;
      const item = want[0];
      for (const [i, el] of got.entries()) {
        if (!isPlainObject(el)) return `${at}[${i}]`;
        if (isPlainObject(item)) {
          const err = propShapeError(el, item, `${at}[${i}]`);
          if (err) return err;
        }
      }
    } else if (isPlainObject(want)) {
      if (!isPlainObject(got)) return at;
      const err = propShapeError(got, want, at);
      if (err) return err;
    } else if (typeof want === "number") {
      // Editor number inputs can hold "" or a numeric string while being edited.
      if (typeof got !== "number" && !(typeof got === "string" && (got === "" || Number.isFinite(Number(got))))) return at;
    } else if (typeof got !== typeof want) {
      return at;
    }
  }
  return null;
}

/** Slot props must be arrays of blocks, nested no deeper than MAX_DEPTH. */
function checkBlocks(blocks: unknown, depth: number, ctx: z.RefinementCtx, count: { n: number }) {
  if (!Array.isArray(blocks)) {
    ctx.addIssue({ code: "custom", message: "Isi block harus berupa daftar" });
    return;
  }
  for (const raw of blocks) {
    const b = shallowBlock.safeParse(raw);
    if (!b.success) {
      ctx.addIssue({ code: "custom", message: "Block tidak valid" });
      return;
    }
    if (++count.n > MAX_BLOCKS) {
      ctx.addIssue({ code: "custom", message: "Terlalu banyak block" });
      return;
    }
    const shapeErr = propShapeError(b.data.props, (BLOCK_DEFAULTS[b.data.type] ?? {}) as Record<string, unknown>, b.data.type);
    if (shapeErr) {
      ctx.addIssue({ code: "custom", message: `Isi block tidak valid (${shapeErr})` });
      return;
    }
    const slot = Object.hasOwn(SLOT_PROPS, b.data.type) ? SLOT_PROPS[b.data.type] : undefined;
    if (!slot) continue;
    const children = b.data.props[slot];
    if (children === undefined) continue;
    if (depth >= MAX_DEPTH) {
      ctx.addIssue({ code: "custom", message: "Section bertingkat tidak didukung" });
      return;
    }
    checkBlocks(children, depth + 1, ctx, count);
  }
}

const blockSchema: z.ZodType<BlockData> = shallowBlock as z.ZodType<BlockData>;

export const pageDataSchema = z
  .object({
    root: z.object({ props: z.record(z.string(), z.unknown()).optional() }).passthrough().optional(),
    content: z.array(blockSchema).max(300),
    zones: z.record(z.string(), z.array(blockSchema)).optional(),
  })
  .superRefine((d, ctx) => {
    const rootErr = isPlainObject(d.root?.props) ? propShapeError(d.root.props, DEFAULT_ROOT as unknown as Record<string, unknown>, "root") : null;
    if (rootErr) ctx.addIssue({ code: "custom", message: `Pengaturan halaman tidak valid (${rootErr})` });
    const count = { n: 0 };
    checkBlocks(d.content, 1, ctx, count);
    for (const zone of Object.values(d.zones ?? {})) checkBlocks(zone, 1, ctx, count);
  });

export const EMPTY_PAGE: PageData = { root: { props: {} }, content: [] };

const MAX_JSON_BYTES = 1_500_000;

export function parsePageData(input: unknown): { ok: true; data: PageData } | { ok: false; error: string } {
  const parsed = pageDataSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.find((i) => i.code === "custom")?.message ?? "Format data halaman tidak valid" };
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
      case "Gallery":
        for (const [i, item] of ((p.items as Record<string, unknown>[] | undefined) ?? []).entries())
          check(id, block.type, galleryItemLabel(item.alt as string, i), item.action ?? { type: "none" });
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
        for (const item of (p.products as Record<string, unknown>[] | undefined) ?? []) {
          add(id, block.type, String(item.name ?? "Produk"), item.action);
          if (p.imageClickable) add(id, block.type, productImageLabel(item.action as never, String(item.name ?? "")), item.action);
        }
        break;
      case "Image":
        if (p.clickable) add(id, block.type, String(p.alt || "Gambar"), p.action);
        break;
      case "Gallery":
        for (const [i, item] of ((p.items as Record<string, unknown>[] | undefined) ?? []).entries())
          add(id, block.type, galleryItemLabel(item.alt as string, i), item.action ?? { type: "none" });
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
        for (const item of (p.products as Record<string, unknown>[] | undefined) ?? []) {
          consider(item.action, String(item.buttonLabel || btn.label || "Beli"), String(item.name ?? ""));
          // A clickable photo reports the same event under its own label.
          if (p.imageClickable) {
            const photo = { ...(item.action as object), trackingLabel: productImageLabel(item.action as never, String(item.name ?? "")) };
            consider(photo, "", String(item.name ?? ""));
          }
        }
        break;
      }
      case "Image":
        if (p.clickable) consider(p.action, String(p.alt || "gambar"));
        break;
      case "Gallery":
        for (const [i, item] of ((p.items as Record<string, unknown>[] | undefined) ?? []).entries())
          consider(item.action ?? { type: "none" }, galleryItemLabel(item.alt as string, i), String(item.alt ?? ""));
        break;
    }
  });
  return found;
}
