// Human-readable labels for blocks in analytics views.
import { SLOT_PROPS } from "./registry";
import type { BlockData, PageData } from "./render";

const TYPE_LABEL: Record<string, string> = {
  Image: "Gambar",
  Button: "Tombol",
  ButtonStack: "Tumpukan tombol",
  ProductGrid: "Grid produk",
  Heading: "Judul",
  Text: "Paragraf",
  Spacer: "Spasi",
  LogoStrip: "Deretan logo",
  Gallery: "Galeri",
  Video: "Video",
  Countdown: "Hitung mundur",
  StickyCta: "Tombol melayang",
  Section: "Section",
  LeadForm: "Form lead",
  Testimonial: "Testimoni",
  Faq: "FAQ",
  SocialProof: "Notifikasi pembeli",
};

const clip = (s: unknown, n = 48) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function describeBlock(b: BlockData): string {
  const p = b.props as Record<string, unknown>;
  const type = TYPE_LABEL[b.type] ?? b.type;
  const detail =
    b.type === "Image" ? clip(p.alt)
    : b.type === "Button" || b.type === "StickyCta" ? clip(p.label)
    : b.type === "ButtonStack" ? `${((p.buttons as unknown[]) ?? []).length} tombol`
    : b.type === "ProductGrid" ? `${((p.products as unknown[]) ?? []).length} produk`
    : b.type === "Gallery" ? `${((p.items as unknown[]) ?? []).length} gambar${p.mode === "grid" ? " (grid)" : ""}`
    : b.type === "Heading" || b.type === "Text" ? clip(p.text)
    : b.type === "LeadForm" ? clip(p.title)
    : b.type === "Testimonial" ? `${((p.items as unknown[]) ?? []).length} testimoni`
    : b.type === "Faq" ? `${((p.items as unknown[]) ?? []).length} pertanyaan`
    : "";
  return detail ? `${type}: ${detail}` : type;
}

/** Blocks in page order with nesting depth; Spacer is skipped (nothing to read there). */
export function orderedBlocks(data: PageData): { id: string; label: string; depth: number; type: string }[] {
  const out: { id: string; label: string; depth: number; type: string }[] = [];
  const walk = (blocks: BlockData[] | undefined, depth: number) => {
    for (const b of blocks ?? []) {
      const id = String(b.props.id ?? "");
      if (id && b.type !== "Spacer") out.push({ id, label: describeBlock(b), depth, type: b.type });
      const slot = SLOT_PROPS[b.type];
      if (slot) walk(b.props[slot] as BlockData[] | undefined, depth + 1);
    }
  };
  walk(data.content, 0);
  return out;
}
