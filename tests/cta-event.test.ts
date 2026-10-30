import { describe, expect, it } from "vitest";
import { ctaEventFromPage } from "@/lib/page-data";
import { DEFAULT_ACTION } from "@/blocks/action";

const karimun = { name: "Niera Karimun", buttonLabel: "", action: { ...DEFAULT_ACTION, url: "https://s.shopee.co.id/a", metaEvent: "AddToCart" } };
const gridProps = { id: "g1", button: { label: "Cek di Shopee" }, products: [karimun] };

const data = {
  content: [
    { type: "Button", props: { id: "b1", label: "Pesan via Shopee", action: { ...DEFAULT_ACTION, url: "https://shopee.co.id/x", metaEvent: "AddToWishlist", value: 189000 } } },
    { type: "ProductGrid", props: gridProps },
  ],
};

describe("server-side CTA event", () => {
  it("takes event, value and content from the published page", () => {
    expect(ctaEventFromPage(data, "b1", "Pesan via Shopee")).toEqual({ name: "AddToWishlist", custom: false, value: 189000, contentName: null });
    expect(ctaEventFromPage(data, "g1", "Cek di Shopee")).toMatchObject({ name: "AddToCart", contentName: "Niera Karimun" });
  });
  it("rejects CTAs that are not on the page", () => {
    expect(ctaEventFromPage(data, "b1", "Purchase palsu")).toBeNull();
    expect(ctaEventFromPage(data, "nope", "Pesan via Shopee")).toBeNull();
  });
});

describe("clickable product photos", () => {
  const grid = (imageClickable: boolean) => ({
    content: [{ type: "ProductGrid", props: { ...gridProps, imageClickable } }],
  });
  it("fire the product's event under their own label when the grid allows it", () => {
    expect(ctaEventFromPage(grid(true), "g1", "Gambar: Niera Karimun")).toMatchObject({ name: "AddToCart", contentName: "Niera Karimun" });
    expect(ctaEventFromPage(grid(true), "g1", "Cek di Shopee")).toMatchObject({ name: "AddToCart" });
  });
  it("are not clickable by default", () => {
    expect(ctaEventFromPage(grid(false), "g1", "Gambar: Niera Karimun")).toBeNull();
    expect(ctaEventFromPage(data, "g1", "Gambar: Niera Karimun")).toBeNull();
  });
  it("render as a link with the product's action only when enabled", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { ProductGridBlock } = await import("@/blocks/components");
    const { BLOCK_DEFAULTS } = await import("@/blocks/defaults");
    const props = { ...BLOCK_DEFAULTS.ProductGrid, products: [{ ...karimun, image: null, price: "", strikePrice: "", badge: "" }] };
    const ctx = { isEditing: false, defaultWa: null } as never;
    const on = renderToStaticMarkup(ProductGridBlock({ ...props, imageClickable: true } as never, ctx));
    const off = renderToStaticMarkup(ProductGridBlock(props as never, ctx));
    expect(on).toMatch(/<a class="lpb-card-media"[^>]*href="https:\/\/s\.shopee\.co\.id\/a"/);
    expect(on).toContain("Gambar: Niera Karimun");
    expect(off).not.toMatch(/<a class="lpb-card-media"/);
  });
});

describe("odd product count", () => {
  it("can center or widen a lone last product in a 2-column grid, and leaves old grids alone", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { ProductGridBlock } = await import("@/blocks/components");
    const { BLOCK_DEFAULTS } = await import("@/blocks/defaults");
    const ctx = { isEditing: false, defaultWa: null } as never;
    const html = (props: Record<string, unknown>) => renderToStaticMarkup(ProductGridBlock({ ...BLOCK_DEFAULTS.ProductGrid, ...props } as never, ctx));
    expect(html({ oddLast: "center" })).toContain("lpb-grid-odd-center");
    expect(html({ oddLast: "full" })).toContain("lpb-grid-odd-full");
    expect(html({ oddLast: undefined })).not.toContain("lpb-grid-odd");
    expect(html({ oddLast: "center", columns: 1 })).not.toContain("lpb-grid-odd");
  });
});
