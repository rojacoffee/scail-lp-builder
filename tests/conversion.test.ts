import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cleanCity, guessMapping, guessSource, mapRows, maskName, parseOrderDate } from "@/lib/buyers";
import { checkWebhookUrl, isPrivateAddress, signature } from "@/lib/webhooks";
import { readGuard } from "@/lib/lead-guard";
import { speedChecks } from "@/blocks/speed-checks";
import { LEAD_FORM_DEFAULTS, LeadFormBlock, stepOneCount } from "@/blocks/lead-form";
import { FaqBlock, FAQ_DEFAULTS, TestimonialBlock, TESTIMONIAL_DEFAULTS } from "@/blocks/proof";
import { SocialProofBlock, SOCIAL_PROOF_DEFAULTS } from "@/blocks/social-proof";
import { renderToHtml } from "@/lib/html";
import type { PageData } from "@/blocks/render";

describe("buyer import", () => {
  it("reads order times as WIB", () => {
    expect(parseOrderDate("2026-10-30 14:22")?.toISOString()).toBe("2026-10-30T07:22:00.000Z");
    expect(parseOrderDate("30/10/2026 14:22")?.toISOString()).toBe("2026-10-30T07:22:00.000Z");
    expect(parseOrderDate("10/30/2026 2:22:00 PM")?.toISOString()).toBe("2026-10-30T07:22:00.000Z");
    expect(parseOrderDate("30 Okt 2026 14.22")?.toISOString()).toBe("2026-10-30T07:22:00.000Z");
    expect(parseOrderDate("2026-10-30T07:22:00Z")?.toISOString()).toBe("2026-10-30T07:22:00.000Z");
    // exceljs gives sheet wall-clock time as UTC
    expect(parseOrderDate(new Date(Date.UTC(2026, 9, 30, 14, 22)))?.toISOString()).toBe("2026-10-30T07:22:00.000Z");
    expect(parseOrderDate("besok")).toBeNull();
    expect(parseOrderDate("2026-13-40")).toBeNull();
  });

  it("guesses Shopee and TikTok columns", () => {
    const shopee = ["No. Pesanan", "Status Pesanan", "Username (Pembeli)", "Nama Penerima", "No. Telepon", "Kota/Kabupaten", "Nama Produk", "Waktu Pesanan Dibuat"];
    expect(guessMapping(shopee)).toEqual({ name: 3, city: 5, product: 6, date: 7 });
    expect(guessSource(shopee, "Order.all.xlsx")).toBe("SHOPEE");
    const tiktok = ["Order ID", "Product Name", "Created Time", "Recipient", "Phone #", "Regency and City"];
    expect(guessMapping(tiktok)).toEqual({ name: 3, city: 5, product: 1, date: 2 });
    expect(guessSource(tiktok, "export.xlsx")).toBe("TIKTOK");
  });

  it("drops rows without a name or date and counts one order item once", () => {
    const sheet = {
      headers: ["Nama", "Kota", "Produk", "Tanggal"],
      rows: [
        ["Rina", "Bandung", "Gamis A", "2026-10-30 10:00"],
        ["Rina", "Bandung", "Gamis A", "2026-10-30 10:00"],
        ["", "Bogor", "Gamis B", "2026-10-30 11:00"],
        ["Dewi", "Solo", "Gamis C", "kemarin"],
      ],
    };
    const r = mapRows(sheet, { name: 0, city: 1, product: 2, date: 3 }, null);
    expect(r.rows).toHaveLength(1);
    expect(r).toMatchObject({ duplicates: 1, skippedNoName: 1, skippedNoDate: 1 });
  });

  it("never shows full names", () => {
    expect(maskName("rina sulistya wati")).toBe("Rina S.");
    expect(maskName("DEWI")).toBe("Dewi");
    expect(maskName("rinashop_99")).toBe("ri***");
    expect(maskName("  ")).toBe("Seseorang");
    expect(cleanCity("KAB. BANDUNG BARAT")).toBe("Bandung Barat");
    expect(cleanCity("KOTA JAKARTA SELATAN")).toBe("Jakarta Selatan");
    expect(cleanCity("Bandung Regency")).toBe("Bandung");
  });
});

describe("webhooks", () => {
  it("refuses private and non-https targets", () => {
    expect(isPrivateAddress("10.1.2.3")).toBe(true);
    expect(isPrivateAddress("100.100.201.106")).toBe(true);
    expect(isPrivateAddress("169.254.169.254")).toBe(true);
    expect(isPrivateAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateAddress("fd00::1")).toBe(true);
    expect(isPrivateAddress("142.250.4.100")).toBe(false);
    expect("error" in checkWebhookUrl("http://example.com/hook")).toBe(true);
    expect("error" in checkWebhookUrl("https://localhost/hook")).toBe(true);
    expect("error" in checkWebhookUrl("https://192.168.1.10/hook")).toBe(true);
    expect("error" in checkWebhookUrl("https://user:pw@example.com/hook")).toBe(true);
    expect("error" in checkWebhookUrl("https://hooks.zapier.com/hooks/catch/1/abc/")).toBe(false);
  });

  it("signs timestamp.body with HMAC-SHA256", () => {
    expect(signature("whsec_x", 1700000000, '{"a":1}')).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    expect(signature("whsec_x", 1700000000, '{"a":1}')).not.toBe(signature("whsec_y", 1700000000, '{"a":1}'));
  });
});

describe("lead guard", () => {
  it("fills defaults and ignores junk", () => {
    expect(readGuard({})).toMatchObject({ enabled: true, perPhonePerHour: 1, minFillSeconds: 3 });
    expect(readGuard({ perPhonePerHour: "lots" }).perPhonePerHour).toBe(1);
    expect(readGuard(null).enabled).toBe(true);
  });
});

describe("two-step lead form", () => {
  const fields = [
    { key: "nama", label: "Nama", type: "text" as const, required: true, placeholder: "", options: "" },
    { key: "wa", label: "WA", type: "tel" as const, required: true, placeholder: "", options: "" },
    { key: "kota", label: "Kota", type: "city" as const, required: true, placeholder: "", options: "" },
  ];
  it("splits fields at step2From", () => {
    expect(stepOneCount({ fields, steps: "1", step2From: 3 })).toBe(3);
    expect(stepOneCount({ fields, steps: "2", step2From: 3 })).toBe(2);
    expect(stepOneCount({ fields, steps: "2", step2From: 99 })).toBe(2);
    expect(stepOneCount({ fields, steps: "2", step2From: 1 })).toBe(1);
  });
  it("marks steps in the markup and keeps every field for no-JS posts", () => {
    const html = renderToHtml(createElement(() => LeadFormBlock({ ...LEAD_FORM_DEFAULTS, fields, steps: "2", step2From: 3, id: "f1" }, { isEditing: false, defaultWa: null, pageId: "p1" })));
    expect(html).toContain('data-lpb-steps="2"');
    expect(html.match(/data-lpb-step="1"/g)).toHaveLength(2);
    expect(html.match(/data-lpb-step="2"/g)).toHaveLength(1);
    expect(html).toContain('name="kota"');
  });
});

describe("trust blocks", () => {
  const ctx = { isEditing: false, defaultWa: null, pageId: "p1" };
  it("renders FAQ as details and escapes text", () => {
    const html = renderToHtml(createElement(() => FaqBlock({ ...FAQ_DEFAULTS, items: [{ q: "COD <b>?</b>", a: "Bisa.\n\nPilih COD." }] }, ctx)));
    expect(html).toContain("<details");
    expect(html).toContain("COD &lt;b&gt;?&lt;/b&gt;");
    expect(html.match(/<p>/g)).toHaveLength(2);
  });
  it("renders testimonial stars", () => {
    const html = renderToHtml(createElement(() => TestimonialBlock({ ...TESTIMONIAL_DEFAULTS, items: [{ image: null, name: "Rina", meta: "Bandung", rating: 4, text: "Mantap" }] }, ctx)));
    expect(html).toContain('aria-label="4 dari 5 bintang"');
  });
  it("puts only settings, never buyers, into the page", () => {
    const html = renderToHtml(createElement(() => SocialProofBlock({ ...SOCIAL_PROOF_DEFAULTS, id: "sp1" }, ctx)));
    expect(html).toContain("data-lpb-sp");
    expect(html).toContain("&quot;b&quot;:&quot;sp1&quot;");
    expect(html).not.toContain("Rina");
  });
});

describe("speed checks", () => {
  const img = { assetId: "a", src: "/lpb-media/img/b/a-1080.webp", variants: {}, width: 1080, height: 1080 };
  it("flags a lazy hero image and too many trackers", () => {
    const data: PageData = { content: [{ type: "Image", props: { id: "i1", image: img, eager: false } }] };
    const f = speedChecks(data, { trackers: 5, headScripts: 0 });
    expect(f.map((x) => x.level)).toEqual(["high", "high"]);
    expect(f[0].blockId).toBe("i1");
  });
  it("is quiet for a lean page", () => {
    const data: PageData = { content: [{ type: "Image", props: { id: "i1", image: img, eager: true } }, { type: "Heading", props: { id: "h", text: "x" } }] };
    expect(speedChecks(data, { trackers: 1, headScripts: 0 })).toEqual([]);
  });
});

describe("webhook address check (IPv6 forms)", () => {
  it("judges embedded IPv4 and only allows global unicast", () => {
    for (const ip of ["::ffff:7f00:1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:0:4136:e378::1", "::7f00:1", "fe80::1", "fd12::1", "ff02::1", "2001:db8::1", "100::1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["2606:4700:4700::1111", "2404:6800:4003:c00::64", "::ffff:8.8.8.8", "64:ff9b::808:808"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
    expect("error" in checkWebhookUrl("https://[::ffff:127.0.0.1]/x")).toBe(true);
    expect("error" in checkWebhookUrl("https://[::ffff:7f00:1]/x")).toBe(true);
    expect("error" in checkWebhookUrl("https://[2606:4700:4700::1111]/x")).toBe(false);
  });
});

describe("xlsx import limits", () => {
  it("refuses a zip that expands too far before parsing it", async () => {
    const JSZip = (await import("jszip")).default;
    const { readSheet } = await import("@/lib/buyers");
    const zip = new JSZip();
    zip.file("xl/worksheets/sheet1.xml", "a".repeat(45 * 1024 * 1024));
    const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    expect(buf.length).toBeLessThan(1024 * 1024);
    const res = await readSheet(new File([new Uint8Array(buf)], "bomb.xlsx"));
    expect(res).toEqual({ error: expect.stringContaining("terlalu besar") });
  });
});

describe("xlsx import limits (lying zip directory)", () => {
  it("counts real inflated bytes, not the declared size", async () => {
    const JSZip = (await import("jszip")).default;
    const { readSheet } = await import("@/lib/buyers");
    const zip = new JSZip();
    zip.file("xl/worksheets/sheet1.xml", "a".repeat(45 * 1024 * 1024));
    const buf = Buffer.from(await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
    // Rewrite every declared uncompressed size (local + central headers) to 10 bytes.
    for (let i = 0; i < buf.length - 4; i++) {
      const sig = buf.readUInt32LE(i);
      if (sig === 0x04034b50) buf.writeUInt32LE(10, i + 22);
      if (sig === 0x02014b50) buf.writeUInt32LE(10, i + 24);
    }
    const res = await readSheet(new File([new Uint8Array(buf)], "liar.xlsx"));
    expect("error" in res).toBe(true);
  });
});

describe("invisible WhatsApp code", async () => {
  const { decodeWaCodes, insertWaCode, isWaCode, visibleText } = await import("@/lib/wa-code");
  it("round-trips and survives edits at either end", () => {
    const msg = insertWaCode("Halo Momsy, saya mau pesan Momsy Folasy.", "JMAKCPEM");
    expect(visibleText(msg)).toBe("Halo Momsy, saya mau pesan Momsy Folasy.");
    expect(decodeWaCodes(msg)).toEqual(["JMAKCPEM"]);
    const cut = msg.slice(0, msg.indexOf("saya"));
    expect(decodeWaCodes(cut)).toEqual(["JMAKCPEM"]);
    const front = msg.slice(msg.indexOf("mau"));
    expect(decodeWaCodes("Kak, " + front)).toEqual(["JMAKCPEM"]);
    expect(decodeWaCodes("Halo Momsy, saya mau pesan Momsy Folasy.")).toEqual([]);
    expect(isWaCode("JMAKCPEM")).toBe(true);
    expect(isWaCode("JMAKCPEI")).toBe(false);
  });
  it("works for one-word and empty messages", () => {
    expect(decodeWaCodes(insertWaCode("Halo", "00000000"))).toEqual(["00000000"]);
    expect(decodeWaCodes(insertWaCode("", "ZZZZZZZZ"))).toEqual(["ZZZZZZZZ"]);
  });
});
