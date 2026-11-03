// Static checks of a page before it goes live: things on the page that make it
// load slower on a phone. Not a measurement; the PageSpeed test and the visitor
// timings (analytics) measure. Pure, so the editor can run it on unsaved edits.
import { SLOT_PROPS } from "./registry";
import type { BlockData, PageData } from "./render";
import { isImage } from "./media";
import { describeBlock } from "./describe";

export type SpeedContext = {
  /** Meta + TikTok pixels, GA4 and Clarity loaded on this page. */
  trackers: number;
  /** <script> tags in the brand's/page's custom head code. */
  headScripts: number;
};

export type SpeedFinding = { level: "high" | "medium" | "info"; title: string; detail: string; blockId?: string };

type Flat = { block: BlockData; index: number };

function flatten(data: PageData): Flat[] {
  const out: Flat[] = [];
  const walk = (blocks: BlockData[] | undefined) => {
    for (const b of Array.isArray(blocks) ? blocks : []) {
      if (!b || typeof b.type !== "string" || !b.props) continue;
      out.push({ block: b, index: out.length });
      const slot = SLOT_PROPS[b.type];
      if (slot) walk(b.props[slot] as BlockData[] | undefined);
    }
  };
  walk(data.content);
  return out;
}

function imagesIn(b: BlockData): number {
  const p = b.props as Record<string, unknown>;
  const list = (key: string, field: string) => ((p[key] as Record<string, unknown>[] | undefined) ?? []).filter((x) => isImage(x?.[field])).length;
  switch (b.type) {
    case "Image":
      return isImage(p.image) ? 1 : 0;
    case "Gallery":
      return list("items", "image");
    case "ProductGrid":
      return list("products", "image");
    case "LogoStrip":
      return list("logos", "image");
    case "Testimonial":
      return list("items", "image");
    case "Section":
      return isImage(p.bgImage) ? 1 : 0;
    default:
      return 0;
  }
}

export function speedChecks(data: PageData, ctx: SpeedContext): SpeedFinding[] {
  const out: SpeedFinding[] = [];
  const blocks = flatten(data).filter((f) => f.block.type !== "Spacer" && f.block.type !== "StickyCta" && f.block.type !== "SocialProof");
  const root = (data.root?.props ?? {}) as Record<string, unknown>;

  // The first thing on screen decides how fast the page "looks" loaded (LCP).
  const first = blocks[0]?.block;
  if (first?.type === "Image" && isImage((first.props as Record<string, unknown>).image) && !(first.props as Record<string, unknown>).eager) {
    out.push({
      level: "high",
      title: "Gambar paling atas belum dimuat langsung",
      detail: "Nyalakan \"Muat langsung (gambar paling atas)\" di block gambar pertama. Gambar ini yang pertama dilihat pengunjung dari iklan.",
      blockId: first.props.id,
    });
  }
  const eager = blocks.filter((f) => f.block.type === "Image" && (f.block.props as Record<string, unknown>).eager);
  if (eager.length > 2) {
    out.push({
      level: "medium",
      title: `${eager.length} gambar diset "Muat langsung"`,
      detail: "Cukup 1-2 gambar paling atas. Sisanya biarkan dimuat saat di-scroll supaya layar pertama lebih cepat tampil.",
      blockId: eager[2].block.props.id,
    });
  }

  const images = blocks.reduce((n, f) => n + imagesIn(f.block), 0);
  if (images > 30) {
    out.push({ level: "medium", title: `${images} gambar di satu halaman`, detail: "Halaman jadi panjang dan berat di HP. Pertimbangkan pindahkan sebagian ke Galeri geser atau halaman lain." });
  }

  for (const f of blocks) {
    const p = f.block.props as Record<string, unknown>;
    if (f.block.type === "Video" && p.source !== "youtube" && p.autoplayMuted) {
      out.push({ level: f.index < 3 ? "high" : "medium", title: "Video MP4 diputar otomatis", detail: "Video autoplay ikut diunduh saat halaman dibuka. Pakai poster dan matikan autoplay, atau pakai YouTube.", blockId: p.id as string });
    }
  }
  const youtube = blocks.filter((f) => f.block.type === "Video" && (f.block.props as Record<string, unknown>).source === "youtube").length;
  if (youtube > 2) out.push({ level: "medium", title: `${youtube} video YouTube`, detail: "Setiap video YouTube memuat pemutarnya sendiri. 1-2 video biasanya cukup." });

  if (isImage(root.pageBgImage)) {
    out.push({ level: "info", title: "Ada gambar latar halaman", detail: "Gambar latar ikut diunduh sebelum isi terlihat rapi. Pastikan ukurannya kecil, atau pakai warna latar saja." });
  }

  if (ctx.trackers > 3) {
    out.push({
      level: "high",
      title: `${ctx.trackers} pixel/tracker terpasang`,
      detail: "Setiap pixel menambah waktu muat. Pasang yang benar-benar dipakai untuk iklan yang sedang jalan; pixel lain bisa dimatikan untuk halaman ini di menu Tracking.",
    });
  } else if (ctx.trackers > 1) {
    out.push({ level: "info", title: `${ctx.trackers} pixel/tracker terpasang`, detail: "Masih wajar. Tambah pixel hanya kalau dipakai untuk iklan." });
  }
  if (ctx.headScripts > 0) {
    out.push({
      level: ctx.headScripts > 2 ? "high" : "medium",
      title: `${ctx.headScripts} script di kode kustom (head)`,
      detail: "Script di head menahan halaman sampai selesai dimuat. Pindahkan ke posisi akhir body kalau bisa, atau hapus yang tidak dipakai.",
    });
  }
  return out;
}

export function findingLabel(data: PageData, blockId: string | undefined): string | null {
  if (!blockId) return null;
  const f = flatten(data).find((x) => x.block.props.id === blockId);
  return f ? describeBlock(f.block) : null;
}
