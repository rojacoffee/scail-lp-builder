// Applies optimizer operations to page data. Pure function: callers decide
// whether the result becomes a draft of the same page or a new A/B variant.
import { DEFAULT_ACTION, withActionDefaults } from "@/blocks/action";
import { BLOCK_DEFAULTS, buttonItemDefault } from "@/blocks/defaults";
import { walkBlocks, type BlockData, type PageData } from "@/blocks/render";
import type { ApplyOp } from "./optimizer";

export type ApplyReport = { data: PageData; applied: number; skipped: string[] };

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function findBlock(data: PageData, id: string): BlockData | null {
  let found: BlockData | null = null;
  walkBlocks(data, (b) => {
    if (!found && String(b.props.id ?? "") === id) found = b;
  });
  return found;
}

// Hosts an AI suggestion may link to: anything already linked on the page, plus marketplaces.
const MARKETPLACE_HOSTS = ["shopee.co.id", "s.shopee.co.id", "tokopedia.com", "tokopedia.link", "tiktok.com", "vt.tiktok.com", "lazada.co.id", "wa.me"];

function pageHosts(data: PageData): Set<string> {
  const hosts = new Set<string>();
  walkBlocks(data, (b) => {
    const p = b.props as Record<string, unknown>;
    for (const c of [p.action, ...((p.buttons as Record<string, unknown>[]) ?? []).map((x) => x.action), ...((p.products as Record<string, unknown>[]) ?? []).map((x) => x.action)]) {
      const a = withActionDefaults(c as never);
      try {
        if (a.type === "url" && a.url) hosts.add(new URL(a.url).hostname.toLowerCase());
      } catch {}
    }
  });
  return hosts;
}

/** An AI link is accepted only if https and pointing at a known host. */
export function allowedAiUrl(data: PageData, url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  const known = pageHosts(data);
  return known.has(host) || MARKETPLACE_HOSTS.some((m) => host === m || host.endsWith(`.${m}`));
}

/** First marketplace/store URL on the page, used when an op has no URL. */
function mainStoreUrl(data: PageData): string | null {
  let url: string | null = null;
  walkBlocks(data, (b) => {
    if (url) return;
    const p = b.props as Record<string, unknown>;
    const candidates = [p.action, ...((p.buttons as Record<string, unknown>[]) ?? []).map((x) => x.action), ...((p.products as Record<string, unknown>[]) ?? []).map((x) => x.action)];
    for (const c of candidates) {
      const a = withActionDefaults(c as never);
      if (a.type === "url" && /^https?:\/\//.test(a.url)) {
        url = a.url;
        return;
      }
    }
  });
  return url;
}

function itemAction(block: BlockData, itemIndex: number | undefined): Record<string, unknown> | null {
  const p = block.props as Record<string, unknown>;
  if (block.type === "ButtonStack") return ((p.buttons as Record<string, unknown>[]) ?? [])[itemIndex ?? 0] ?? null;
  if (block.type === "ProductGrid") return ((p.products as Record<string, unknown>[]) ?? [])[itemIndex ?? 0] ?? null;
  if (block.type === "Button" || block.type === "StickyCta" || block.type === "Image") return p;
  return null;
}

export function applyOps(input: PageData, ops: ApplyOp[]): ApplyReport {
  const data = clone(input);
  data.content ??= [];
  let applied = 0;
  const skipped: string[] = [];
  const skip = (op: ApplyOp, why: string) => skipped.push(`${op.op}: ${why}`);

  for (const op of ops) {
    switch (op.op) {
      case "move_block": {
        const from = data.content.findIndex((b) => String(b.props.id ?? "") === op.blockId);
        if (from < 0) {
          skip(op, "block tidak ada di level atas");
          break;
        }
        const [block] = data.content.splice(from, 1);
        data.content.splice(Math.min(op.toIndex, data.content.length), 0, block);
        applied++;
        break;
      }
      case "set_button_label": {
        const block = findBlock(data, op.blockId);
        const target = block ? itemAction(block, op.itemIndex) : null;
        if (!block || !target) {
          skip(op, "tombol tidak ditemukan");
          break;
        }
        if (block.type === "ProductGrid") target.buttonLabel = op.label;
        else target.label = op.label;
        applied++;
        break;
      }
      case "set_text": {
        const block = findBlock(data, op.blockId);
        if (!block || (block.type !== "Heading" && block.type !== "Text")) {
          skip(op, "bukan block judul/paragraf");
          break;
        }
        block.props.text = op.text;
        applied++;
        break;
      }
      case "make_image_clickable": {
        const block = findBlock(data, op.blockId);
        if (op.url && !allowedAiUrl(data, op.url)) {
          skip(op, "link dari AI tidak dikenal, tidak dipakai");
          break;
        }
        const url = op.url ?? mainStoreUrl(data);
        if (!block || block.type !== "Image" || !url) {
          skip(op, !url ? "tidak ada link toko di halaman" : "bukan block gambar");
          break;
        }
        const current = withActionDefaults(block.props.action as never);
        block.props.clickable = true;
        block.props.action = { ...current, type: "url", url: current.url || url, metaEvent: current.metaEvent || "AddToWishlist" };
        applied++;
        break;
      }
      case "set_meta_event": {
        const block = findBlock(data, op.blockId);
        const target = block ? itemAction(block, op.itemIndex) : null;
        if (!block || !target) {
          skip(op, "tombol tidak ditemukan");
          break;
        }
        target.action = { ...withActionDefaults(target.action as never), metaEvent: op.event };
        applied++;
        break;
      }
      case "add_sticky_cta": {
        if (data.content.some((b) => b.type === "StickyCta")) {
          skip(op, "halaman sudah punya tombol melayang");
          break;
        }
        if (op.url && !allowedAiUrl(data, op.url)) {
          skip(op, "link dari AI tidak dikenal, tidak dipakai");
          break;
        }
        const url = op.url ?? mainStoreUrl(data);
        if (!url) {
          skip(op, "tidak ada link toko di halaman");
          break;
        }
        data.content.push({
          type: "StickyCta",
          props: {
            ...BLOCK_DEFAULTS.StickyCta,
            ...buttonItemDefault,
            label: op.label,
            action: { ...DEFAULT_ACTION, url, metaEvent: "AddToWishlist" },
            id: `StickyCta-${crypto.randomUUID()}`,
          },
        });
        applied++;
        break;
      }
    }
  }
  return { data, applied, skipped };
}
