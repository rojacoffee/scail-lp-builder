import "server-only";
import { prisma } from "@/lib/prisma";
import { leadFormRateLimit } from "@/lib/rate-limit";
import { notifyNewLead } from "@/lib/email";
import { sendCapi } from "@/lib/capi";
import { resolveSite } from "@/lib/site";
import { normalizeWaNumber } from "@/blocks/action";
import { fieldKey, fillTemplate, findLeadForm, type LeadFormProps } from "@/blocks/lead-form";
import type { PageData } from "@/blocks/render";

export type LeadSubmission = {
  page: string;
  block: string;
  honeypot: string;
  values: Record<string, string>;
  attribution: Record<string, string>;
  visitorId: string | null;
  eventId: string | null;
  fbp: string | null;
  fbc: string | null;
  url: string | null;
};

export type LeadResult =
  | { ok: true; after: LeadFormProps["after"]; message: string; redirect: string | null }
  | { ok: false; status: number; error: string };

const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "ttclid", "gclid", "referrer", "landing"];
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

/** Pull a submission out of either a JSON body (runtime.js) or a plain form post. */
export function readSubmission(input: FormData | Record<string, unknown>): LeadSubmission {
  const get = (k: string): string => {
    const v = input instanceof FormData ? input.get(k) : input[k];
    return typeof v === "string" ? v : "";
  };
  const values: Record<string, string> = {};
  const attribution: Record<string, string> = {};
  const entries: [string, unknown][] =
    input instanceof FormData
      ? [...input.entries()]
      : Object.entries((input.fields as Record<string, unknown>) ?? {});
  for (const [k, v] of entries) {
    if (typeof v !== "string" || k.startsWith("_") || k === "website") continue;
    values[k] = v;
  }
  const isForm = input instanceof FormData;
  const attr = isForm ? null : ((input.attribution as Record<string, unknown> | undefined) ?? {});
  for (const k of ATTRIBUTION_KEYS) {
    const v = isForm ? (input as FormData).get(`_${k}`) : attr![k];
    if (typeof v === "string" && v) attribution[k] = v.slice(0, 500);
  }
  return {
    page: get("_page"),
    block: get("_block"),
    honeypot: get("website"),
    values,
    attribution,
    visitorId: get("_vid").slice(0, 64) || null,
    eventId: get("_eid").slice(0, 80) || null,
    fbp: get("_fbp").slice(0, 200) || null,
    fbc: get("_fbc").slice(0, 300) || null,
    url: /^https?:\/\//.test(get("_url")) ? get("_url").slice(0, 500) : null,
  };
}

/** `site` is the brand slug ({brand}.scail.id) or a custom hostname, as for page rendering. */
export async function submitLead(site: string, ip: string, sub: LeadSubmission, ua: string | null = null): Promise<LeadResult> {
  const resolved = await resolveSite(site);
  const brand = resolved ? await prisma.brand.findUnique({ where: { slug: resolved.brandSlug } }) : null;
  if (!brand || !brand.active) return { ok: false, status: 404, error: "Halaman tidak ditemukan" };
  // Counted only for real brands, keyed per brand (one brand's flood can't block another's forms).
  if (!leadFormRateLimit(ip, brand.id).ok) return { ok: false, status: 429, error: "Terlalu banyak kiriman. Coba lagi sebentar lagi." };
  const page = sub.page
    ? await prisma.page.findFirst({ where: { id: sub.page, brandId: brand.id, status: "PUBLISHED" }, include: { publishedVersion: true } })
    : null;
  if (!page?.publishedVersion) return { ok: false, status: 404, error: "Form tidak ditemukan" };

  const data = page.publishedVersion.data as unknown as PageData;
  const form = findLeadForm(data.content, sub.block);
  if (!form) return { ok: false, status: 404, error: "Form tidak ditemukan" };

  // Only fields defined in the published form are accepted.
  const clean: Record<string, string> = {};
  const labels: Record<string, string> = {};
  let name: string | null = null;
  let phone: string | null = null;
  let email: string | null = null;
  for (const [i, field] of (form.fields ?? []).entries()) {
    const key = fieldKey(field.key || field.label, i);
    const raw = (sub.values[key] ?? "").trim().slice(0, field.type === "textarea" ? 1000 : 200);
    if (field.required && !raw) return { ok: false, status: 422, error: `${field.label || key} wajib diisi.` };
    if (!raw) continue;
    if (field.type === "tel") {
      const n = normalizeWaNumber(raw);
      if (n.length < 9 || n.length > 15) return { ok: false, status: 422, error: `${field.label || "Nomor HP"} tidak valid.` };
      clean[key] = n;
      phone ??= n;
    } else if (field.type === "email") {
      if (!EMAIL_RE.test(raw)) return { ok: false, status: 422, error: `${field.label || "Email"} tidak valid.` };
      clean[key] = raw.toLowerCase();
      email ??= clean[key];
    } else if (field.type === "select") {
      const options = (field.options || "").split(",").map((o) => o.trim()).filter(Boolean);
      if (options.length && !options.includes(raw)) return { ok: false, status: 422, error: `${field.label || key} tidak valid.` };
      clean[key] = raw;
    } else {
      clean[key] = raw;
      if (!name && (key === "nama" || key === "name" || field.type === "text")) name = raw;
    }
    labels[key] = field.label || key;
  }

  // Bots fill the hidden field. Store as spam and answer as if it worked.
  const isSpam = !!sub.honeypot;
  const lead = await prisma.lead.create({
    data: {
      brandId: brand.id,
      pageId: page.id,
      pageVersionId: page.publishedVersion.id,
      fields: { values: clean, labels, blockId: sub.block },
      name,
      phone,
      email,
      status: isSpam ? "SPAM" : "NEW",
      attribution: sub.attribution,
      visitorId: sub.visitorId,
      eventId: sub.eventId,
    },
  });
  if (!isSpam) {
    notifyNewLead(lead.id);
    if (form.metaEvent && sub.eventId) {
      sendCapi(
        brand.id,
        [{ name: form.metaEvent, id: sub.eventId, time: new Date(), url: sub.url, ip: ip === "unknown" ? null : ip, ua, fbp: sub.fbp, fbc: sub.fbc, visitorId: sub.visitorId, phone, email }],
        page.pixelOverride,
      );
    }
  }

  let redirect: string | null = null;
  if (form.after === "redirect" && /^https?:\/\//i.test(form.redirectUrl ?? "")) redirect = form.redirectUrl;
  if (form.after === "whatsapp") {
    const number = normalizeWaNumber(form.waNumber || brand.defaultWaNumber || "");
    if (number) {
      const text = fillTemplate(form.waTemplate || "", clean).trim();
      redirect = `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
    }
  }
  return { ok: true, after: form.after, message: form.successMessage || "Terima kasih! Data kamu sudah kami terima.", redirect };
}
