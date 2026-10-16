import { describe, expect, it } from "vitest";
import { applyOps } from "@/lib/ai/apply";
import { DEFAULT_ACTION } from "@/blocks/action";

const page = {
  content: [
    { type: "Image", props: { id: "img", alt: "Banner", clickable: false, action: DEFAULT_ACTION } },
    { type: "ProductGrid", props: { id: "grid", products: [{ name: "A", buttonLabel: "", action: { ...DEFAULT_ACTION, url: "https://shopee.co.id/x", metaEvent: "AddToWishlist" } }] } },
    { type: "Heading", props: { id: "h", text: "Lama" } },
    { type: "Button", props: { id: "btn", label: "Beli", action: { ...DEFAULT_ACTION, url: "https://shopee.co.id/x" } } },
  ],
};

describe("AI apply ops", () => {
  it("moves, relabels, rewrites and makes images clickable without touching the input", () => {
    const r = applyOps(page, [
      { op: "move_block", blockId: "btn", toIndex: 1 },
      { op: "set_button_label", blockId: "grid", itemIndex: 0, label: "Cek harga" },
      { op: "set_text", blockId: "h", text: "Baru" },
      { op: "make_image_clickable", blockId: "img" },
      { op: "set_meta_event", blockId: "btn", event: "AddToCart" },
    ]);
    expect(r.applied).toBe(5);
    expect(r.data.content!.map((b) => b.props.id)).toEqual(["img", "btn", "grid", "h"]);
    const img = r.data.content![0].props as Record<string, any>;
    expect(img.clickable).toBe(true);
    expect(img.action.url).toBe("https://shopee.co.id/x");
    expect((r.data.content![1].props as any).action.metaEvent).toBe("AddToCart");
    expect((page.content[0].props as any).clickable).toBe(false);
  });
  it("skips invalid targets and adds one sticky CTA at most", () => {
    const r = applyOps(page, [
      { op: "set_text", blockId: "btn", text: "x" },
      { op: "add_sticky_cta", label: "Pesan sekarang" },
      { op: "add_sticky_cta", label: "Lagi" },
    ]);
    expect(r.applied).toBe(1);
    expect(r.skipped.length).toBe(2);
    expect(r.data.content!.filter((b) => b.type === "StickyCta")).toHaveLength(1);
  });
});

describe("AI link safety", () => {
  it("rejects unknown hosts and non-https links from the model", () => {
    const r = applyOps(page, [
      { op: "make_image_clickable", blockId: "img", url: "https://evil.example/phish" },
      { op: "add_sticky_cta", label: "Beli", url: "https://shopee.co.id/niera.studios" },
    ]);
    expect(r.applied).toBe(1);
    expect(r.skipped[0]).toContain("tidak dikenal");
  });
});
