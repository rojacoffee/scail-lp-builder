import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { actionAttrs, actionHasEvent, toAppLink, normalizeWaNumber, DEFAULT_ACTION } from "@/blocks/action";
import { renderToHtml, styleToString } from "@/lib/html";
import { scanCustomCode, pixelHeadHtml, cleanIdList, META_PIXEL_RE } from "@/lib/tracking";
import { resolveHost } from "@/lib/hosts";
import { safeUrl } from "@/blocks/media";

describe("ButtonAction", () => {
  it("turns shopee.co.id links into universal links", () => {
    expect(toAppLink("https://shopee.co.id/niera.studios")).toBe("https://shopee.co.id/universal-link/niera.studios?deep_and_web=1");
    expect(toAppLink("https://s.shopee.co.id/6VMzLv4Uti")).toBe("https://s.shopee.co.id/6VMzLv4Uti");
    expect(toAppLink("https://shopee.co.id/universal-link/x?deep_and_web=1")).toBe("https://shopee.co.id/universal-link/x?deep_and_web=1");
  });

  it("normalizes Indonesian WhatsApp numbers", () => {
    expect(normalizeWaNumber("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeWaNumber("+62 812 3456 7890")).toBe("6281234567890");
  });

  it("maps Meta events to TikTok in auto mode and drops unsafe URLs", () => {
    const attrs = actionAttrs({ ...DEFAULT_ACTION, url: "https://shopee.co.id/x", metaEvent: "Lead" }, "Daftar");
    expect(JSON.parse(attrs["data-lpb"]!)).toMatchObject({ m: "Lead", t: "SubmitForm", l: "Daftar", u: true });
    expect(actionAttrs({ ...DEFAULT_ACTION, url: "javascript:alert(1)" }, "x").href).toBeUndefined();
  });

  it("builds wa.me links with the brand fallback number", () => {
    const attrs = actionAttrs({ ...DEFAULT_ACTION, type: "whatsapp", waMessage: "Halo kak" }, "WA", "6281200000000");
    expect(attrs.href).toBe("https://wa.me/6281200000000?text=Halo%20kak");
  });

  it("detects whether an action fires an event", () => {
    expect(actionHasEvent({ ...DEFAULT_ACTION })).toBe(false);
    expect(actionHasEvent({ ...DEFAULT_ACTION, metaEvent: "custom", metaCustomEvent: "" })).toBe(false);
    expect(actionHasEvent({ ...DEFAULT_ACTION, metaEvent: "AddToCart" })).toBe(true);
  });
});

describe("custom code scanner", () => {
  it("blocks Meta and TikTok base code and extracts IDs", () => {
    const r = scanCustomCode("<script>fbq('init', '123456789012345');fbq('track','PageView')</script><script>ttq.load('C123ABC456DEF789GHI0')</script>");
    expect(r.blocked).toBe(true);
    expect(r.metaIds).toEqual(["123456789012345"]);
    expect(r.tiktokIds).toEqual(["C123ABC456DEF789GHI0"]);
  });
  it("allows other snippets", () => {
    expect(scanCustomCode('<meta name="facebook-domain-verification" content="x">').blocked).toBe(false);
  });
  it("emits one PageView for several Meta pixels and rejects bad IDs", () => {
    const html = pixelHeadHtml({ meta: ["123456789012345", "987654321098765", "x');alert(1);//"], tiktok: [], ga4: null, clarity: null });
    expect(html.match(/fbq\('track','PageView'\)/g)).toHaveLength(1);
    expect(html).not.toContain("alert");
    expect(cleanIdList([" 123456789012345 ", "abc", "123456789012345"], META_PIXEL_RE)).toEqual(["123456789012345"]);
  });
});

describe("html serializer", () => {
  it("escapes text and attributes and serializes styles", () => {
    const el = createElement("a", { href: 'x"><script>', className: "c", style: { paddingTop: 8, fontWeight: 700, "--lpb-cols": 2 } }, "<b>hi</b>");
    expect(renderToHtml(el)).toBe('<a href="x&quot;&gt;&lt;script&gt;" class="c" style="padding-top:8px;font-weight:700;--lpb-cols:2">&lt;b&gt;hi&lt;/b&gt;</a>');
    expect(styleToString({ marginTop: 0, background: undefined })).toBe("margin-top:0");
  });
});

describe("host routing", () => {
  it("separates the app host, brand subdomains, and custom domains", () => {
    process.env.EXTRA_ROOT_DOMAINS = "localhost";
    expect(resolveHost("lp.scail.id")).toEqual({ kind: "app" });
    expect(resolveHost("niera.scail.id")).toEqual({ kind: "brand", brandSlug: "niera" });
    expect(resolveHost("www.scail.id")).toEqual({ kind: "app" });
    expect(resolveHost("a.b.scail.id")).toEqual({ kind: "app" });
    expect(resolveHost("lp.nierastudio.id")).toEqual({ kind: "custom", hostname: "lp.nierastudio.id" });
    expect(resolveHost("100.100.201.106:4005")).toEqual({ kind: "app" });
    expect(resolveHost("localhost:4005")).toEqual({ kind: "app" });
  });
  it("only allows http(s) or root-relative URLs", () => {
    expect(safeUrl("/lpb-media/a.webp")).toBe("/lpb-media/a.webp");
    expect(safeUrl("//evil.com/x")).toBeNull();
    expect(safeUrl("javascript:alert(1)")).toBeNull();
  });
});
