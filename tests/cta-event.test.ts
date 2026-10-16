import { describe, expect, it } from "vitest";
import { ctaEventFromPage } from "@/lib/page-data";
import { DEFAULT_ACTION } from "@/blocks/action";

const data = {
  content: [
    { type: "Button", props: { id: "b1", label: "Pesan via Shopee", action: { ...DEFAULT_ACTION, url: "https://shopee.co.id/x", metaEvent: "AddToWishlist", value: 189000 } } },
    {
      type: "ProductGrid",
      props: {
        id: "g1",
        button: { label: "Cek di Shopee" },
        products: [{ name: "Niera Karimun", buttonLabel: "", action: { ...DEFAULT_ACTION, url: "https://s.shopee.co.id/a", metaEvent: "AddToCart" } }],
      },
    },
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
