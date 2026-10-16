import { describe, expect, it } from "vitest";
import { parsePageData } from "@/lib/page-data";
import { renderToHtml } from "@/lib/html";
import { HeadingBlock } from "@/blocks/components";
import { pagePixels } from "@/lib/capi";

describe("page data validation (audit)", () => {
  const ok = (content: unknown) => parsePageData({ root: { props: {} }, content }).ok;
  it("rejects inherited object keys as block types", () => {
    expect(ok([{ type: "toString", props: {} }])).toBe(false);
  });
  it("rejects a Section whose content is not a list of blocks", () => {
    expect(ok([{ type: "Section", props: { content: "x" } }])).toBe(false);
    expect(ok([{ type: "Section", props: { content: [{ type: "Nope", props: {} }] } }])).toBe(false);
  });
  it("rejects nested sections and accepts a normal one", () => {
    const inner = { type: "Section", props: { content: [] } };
    expect(ok([{ type: "Section", props: { content: [inner] } }])).toBe(false);
    expect(ok([{ type: "Section", props: { content: [{ type: "Heading", props: { text: "Hi" } }] } }])).toBe(true);
  });
});

describe("heading tag", () => {
  it("never emits a tag from saved data", () => {
    const html = renderToHtml(HeadingBlock({ text: "x", level: 'h1 onclick="a"' } as never));
    expect(html).toContain("<h2 ");
    expect(html).not.toContain("onclick");
  });
});

describe("page pixel selection", () => {
  it("limits server events to the page's pixels", () => {
    expect(pagePixels(["A", "B"], ["B"])).toEqual(["B"]);
    expect(pagePixels(["A", "B"], [])).toEqual(["A", "B"]);
    expect(pagePixels(["A"], ["X"])).toEqual([]);
  });
});
