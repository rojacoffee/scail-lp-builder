import "server-only";
import { prisma } from "@/lib/prisma";
import { leadFormRateLimit } from "@/lib/rate-limit";
import { notifyNewLead } from "@/lib/email";
import { sendCapi } from "@/lib/capi";
import { createHmac, timingSafeEqual } from "node:crypto";
import { guardReason, hashIp, readGuard } from "@/lib/lead-guard";
import { sendLeadWebhooks } from "@/lib/webhooks";
import { resolveSite } from "@/lib/site";
import { normalizeWaNumber } from "@/blocks/action";
import { fieldKey, fillTemplate, findLeadForm, stepOneCount, type LeadFormProps } from "@/blocks/lead-form";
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
  /** "partial" = step 1 of a two-step form. */
  stage: "partial" | "final";
  /** Token of the partial lead this final submission completes. */
  partialToken: string | null;
  /** ms between page open and submit (runtime only; null without JavaScript). */
  fillMs: number | null;
};

export type LeadResult =
  | { ok: true; after: LeadFormProps["after"]; message: string; redirect: string | null; partial?: string; track?: boolean }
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
    stage: get("_stage") === "partial" ? "partial" : "final",
    partialToken: get("_partial").slice(0, 120) || null,
    fillMs: /^\d{1,9}$/.test(get("_ft")) ? Number(get("_ft")) : null,
  };
}

/**
 * A lead a step-1 token may still touch: same brand, page and form run, step 2
 * not sent yet (fields.stage = "partial"), started in the last 3 hours. Once
 * step 2 arrives the stage is gone, so the token stops working.
 */
function waitingForStepTwo(id: string, brandId: string, pageId: string) {
  return {
    id,
    brandId,
    pageId,
    status: { in: ["PARTIAL" as const, "SUSPECT" as const] },
    fields: { path: ["stage"], equals: "partial" },
    createdAt: { gte: new Date(Date.now() - 3 * 3600_000) },
  };
}

// Partial-lead tokens: the lead id plus an HMAC, so a visitor can only complete the lead they started.
function tokenSig(leadId: string): string {
  return createHmac("sha256", `partial:${process.env.SECRET_KEY ?? ""}`).update(leadId).digest("base64url").slice(0, 22);
}
export function partialToken(leadId: string): string {
  return `${leadId}.${tokenSig(leadId)}`;
}
function partialLeadId(token: string | null): string | null {
  if (!token) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig) return null;
  const want = Buffer.from(tokenSig(id));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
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
  const partial = sub.stage === "partial" && form.steps === "2";
  const limit = partial ? stepOneCount(form) : (form.fields ?? []).length;
  const guard = readGuard(brand.leadGuard);
  for (const [i, field] of (form.fields ?? []).entries()) {
    if (i >= limit) break;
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
      if (!name && (key === "nama" || key === "name" || field.type === "text")) {
        if (guard.enabled && guard.minNameLen > 0 && raw.replace(/\s+/g, "").length < guard.minNameLen) {
          return { ok: false, status: 422, error: `${field.label || "Nama"} terlalu pendek.` };
        }
        name = raw;
      }
    }
    labels[key] = field.label || key;
  }

  // Bots fill the hidden field. Store as spam and answer as if it worked.
  const isSpam = !!sub.honeypot;
  const ipHash = hashIp(ip);
  const success = { ok: true as const, after: form.after, message: form.successMessage || "Terima kasih! Data kamu sudah kami terima.", redirect: null };

  if (partial) {
    // Step 1 only: keep the contact so the team can follow up if step 2 never comes.
    // Back and "Lanjut" again: update the same partial lead.
    const againId = partialLeadId(sub.partialToken);
    const again = againId ? await prisma.lead.findFirst({ where: waitingForStepTwo(againId, brand.id, page.id), select: { id: true, status: true, flagReason: true } }) : null;
    // Same rules as a full submission; held step-1 leads are not sent anywhere.
    const fresh = isSpam ? null : await guardReason(guard, brand.id, { phone, ipHash, fillMs: sub.fillMs, excludeLeadId: again?.id ?? null, countPartial: true });
    // A held lead stays held: going back and editing step 1 cannot clear it.
    const reason = fresh ?? (again?.status === "SUSPECT" ? again.flagReason ?? "held" : null);
    const data = {
      pageVersionId: page.publishedVersion.id,
      fields: { values: clean, labels, blockId: sub.block, stage: "partial" },
      name,
      phone,
      email,
      status: isSpam ? ("SPAM" as const) : reason ? ("SUSPECT" as const) : ("PARTIAL" as const),
      flagReason: reason,
      attribution: sub.attribution,
      visitorId: sub.visitorId,
      ipHash,
    };
    const lead = again
      ? await prisma.lead.update({ where: { id: again.id }, data })
      : await prisma.lead.create({ data: { brandId: brand.id, pageId: page.id, ...data } });
    if (data.status === "PARTIAL" && !again) sendLeadWebhooks(brand.id, "lead.partial", lead.id);
    // Spam gets no token. A held step 1 does, so step 2 completes the same (held) lead.
    return { ...success, partial: data.status === "SPAM" ? undefined : partialToken(lead.id) };
  }

  // Completing a step-1 lead: same brand, page and form, still waiting for step 2.
  const startedId = partialLeadId(sub.partialToken);
  const started = startedId
    ? await prisma.lead.findFirst({ where: waitingForStepTwo(startedId, brand.id, page.id) })
    : null;
  const fresh = isSpam ? null : await guardReason(guard, brand.id, { phone, ipHash, fillMs: sub.fillMs, excludeLeadId: started?.id ?? null });
  // Completing a held step 1 never turns it into a clean lead.
  const reason = fresh ?? (started?.status === "SUSPECT" ? started.flagReason ?? "held" : null);
  const status = isSpam ? "SPAM" : reason ? "SUSPECT" : "NEW";
  const leadData = {
    pageVersionId: page.publishedVersion.id,
    fields: { values: clean, labels, blockId: sub.block },
    name,
    phone,
    email,
    status,
    flagReason: reason,
    attribution: sub.attribution,
    visitorId: sub.visitorId,
    eventId: sub.eventId,
    ipHash,
  } as const;
  const lead = started
    ? await prisma.lead.update({ where: { id: started.id }, data: leadData })
    : await prisma.lead.create({ data: { brandId: brand.id, pageId: page.id, ...leadData } });
  if (status === "NEW") {
    notifyNewLead(lead.id);
    sendLeadWebhooks(brand.id, "lead.created", lead.id);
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
  // Held or spam leads still get a normal answer, but the browser pixel skips them (no double Lead).
  return { ...success, redirect, track: status === "NEW" };
}
