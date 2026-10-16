import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { fieldKey, fillTemplate, findLeadForm, LeadFormBlock, LEAD_FORM_DEFAULTS } from "@/blocks/lead-form";
import { renderToHtml } from "@/lib/html";

describe("lead form", () => {
  it("derives safe field keys", () => {
    expect(fieldKey("Nomor WhatsApp", 0)).toBe("nomor_whatsapp");
    expect(fieldKey("!!!", 2)).toBe("field_3");
  });
  it("fills WhatsApp templates and drops unknown keys", () => {
    expect(fillTemplate("Halo, saya {nama} dari {kota}{x}", { nama: "Dinda", kota: "Bandung" })).toBe("Halo, saya Dinda dari Bandung");
  });
  it("finds a form block inside sections", () => {
    const content = [{ type: "Section", props: { id: "s1", content: [{ type: "LeadForm", props: { id: "f1", title: "Daftar" } }] } }];
    expect(findLeadForm(content, "f1")?.title).toBe("Daftar");
    expect(findLeadForm(content, "nope")).toBeNull();
  });
  it("renders a working no-JS form with page id and honeypot", () => {
    const html = renderToHtml(createElement(() => LeadFormBlock({ ...LEAD_FORM_DEFAULTS, id: "f1" }, { isEditing: false, defaultWa: null, pageId: "p1" })));
    expect(html).toContain('action="/lpb-lead"');
    expect(html).toContain('name="_page" value="p1"');
    expect(html).toContain('name="website"');
    expect(html).toContain('name="wa"');
  });
});
