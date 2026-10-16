// Validation and inspection of Puck page data before it is stored or published.
import { z } from "zod";
import { actionHasEvent } from "@/blocks/action";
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
