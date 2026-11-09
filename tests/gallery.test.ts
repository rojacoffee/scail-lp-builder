import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GalleryBlock } from "@/blocks/components";
import { BLOCK_DEFAULTS } from "@/blocks/defaults";
import { DEFAULT_ACTION } from "@/blocks/action";
import { ctaEventFromPage, parsePageData, trackingIssues } from "@/lib/page-data";

const img = (n: number) => ({ src: `/lpb-media/img/b/${n}-1080.webp`, variants: { "1080": `/lpb-media/img/b/${n}-1080.webp` }, width: 1080, height: 1080 });
const items = [
  { image: img(1), alt: "Payday Sale", action: { ...DEFAULT_ACTION, url: "https://s.shopee.co.id/x", metaEvent: "AddToCart" } },
  { image: img(2), alt: "Sunny Summer", action: { ...DEFAULT_ACTION, type: "none" as const } },
];
const ctx = { isEditing: false, defaultWa: null };
const render = (props: Record<string, unknown>) => renderToStaticMarkup(GalleryBlock({ ...BLOCK_DEFAULTS.Gallery, items, ...props } as never, ctx));

describe("gallery block", () => {
  it("renders a swipe carousel with peeking cards and only the linked image clickable", () => {
    const html = render({});
    expect(html).toContain("--lpb-gal-w:85%");
    expect(html).toContain('data-lpb-gal="0"');
    expect(html).toMatch(/<a class="lpb-gal-item"[^>]*href="https:\/\/s\.shopee\.co\.id\/x"/);
    expect(html).toContain("Payday Sale");
    expect(html.match(/<a class="lpb-gal-item"/g)?.length).toBe(1);
    expect(html.match(/<span/g)?.length).toBe(2);
  });
  it("renders a full-width slideshow with autoplay and optional dots", () => {
    const html = render({ mode: "slideshow", autoplay: 4, cardWidth: 60 });
    expect(html).toContain("lpb-gal-show");
    expect(html).toContain("--lpb-gal-w:100%");
    expect(html).toContain('data-lpb-gal="4000"');
    expect(render({ dots: false })).not.toContain("lpb-gal-dots");
  });
  it("renders an image grid without slider parts", () => {
    const html = render({ mode: "grid", columns: 3, ratio: "4/5" });
    expect(html).toContain("lpb-galgrid lpb-galgrid-crop");
    expect(html).toContain("--lpb-cols:3");
    expect(html).toContain("--lpb-gal-ar:4/5");
    expect(html).not.toContain("lpb-gal-track");
    expect(html).not.toContain("lpb-gal-dots");
    expect(html).not.toContain("data-lpb-gal");
    expect(html.match(/<a class="lpb-galgrid-item"/g)?.length).toBe(1);
    // Saved before grid existed: no columns/ratio props -> 2 columns, original shape.
    const old = render({ mode: "grid", columns: undefined, ratio: undefined });
    expect(old).toContain("--lpb-cols:2");
    expect(old).not.toContain("lpb-galgrid-crop");
  });
});

const page = { root: { props: {} }, content: [{ type: "Gallery", props: { ...BLOCK_DEFAULTS.Gallery, id: "g1", items } }] };

describe("gallery tracking", () => {
  it("is valid page data", () => {
    expect(parsePageData(page).ok).toBe(true);
  });
  it("resolves the clicked image's event server-side", () => {
    expect(ctaEventFromPage(page as never, "g1", "Payday Sale")).toMatchObject({ name: "AddToCart", contentName: "Payday Sale" });
    expect(ctaEventFromPage(page as never, "g1", "Sunny Summer")).toBeNull();
  });
  it("does not flag images that are not clickable", () => {
    expect(trackingIssues(page as never, true)).toEqual([]);
  });
});
