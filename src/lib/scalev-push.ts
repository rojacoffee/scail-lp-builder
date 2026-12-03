import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { buildExportHtml } from "@/lib/export-html";
import { DEFAULT_FORM, type OrderFormOptions } from "@/lib/scalev-form";
import { ScalevError, createDisplay, createPage, getPage, latestTrackingRevision, readPageScalev, updatePage, type AfterSubmit, type PageScalev } from "@/lib/scalev";
import type { PageData } from "@/blocks/render";

const MAX_DATA = 2_000_000;
const msg = (e: unknown) => (e instanceof ScalevError ? e.message : e instanceof Error && e.name === "TimeoutError" ? "Scalev tidak merespons. Coba lagi." : "Gagal menghubungi Scalev.");

export type PageForPush = {
  id: string;
  brandId: string;
  title: string;
  status: string;
  noindex: boolean;
  scalev: unknown;
  brand: { id: string; slug: string; defaultWaNumber: string | null };
};
export type PushResult = { error: string } | { ok: true; created: boolean; published: boolean; scalevPageId: number; slug: string; warnings: string[] };

export type PushInput = {
  slug: string;
  storeId: number | null;
  variantIds: number[];
  bundleIds: number[];
  fbPixelIds: number[];
  tiktokPixelIds: number[];
  afterSubmit: AfterSubmit;
  submitEvent: "InitiateCheckout" | "Purchase" | "Lead" | "";
  form: OrderFormOptions;
  waToOrder: boolean;
  publish: boolean;
};

const TIKTOK_EVENT: Record<string, string> = { InitiateCheckout: "InitiateCheckout", Purchase: "CompletePayment", Lead: "SubmitForm" };
const ints = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 50) : []);

/** Send the editor content to Scalev: first time creates the page, later adds a new version to the same page. */
export async function pushPageToScalev(
  page: PageForPush,
  key: string,
  userId: string,
  data: PageData,
  input: PushInput,
): Promise<PushResult> {
  if (page.status === "ARCHIVED") return { error: "Halaman ada di sampah." };
  if (!data || typeof data !== "object" || JSON.stringify(data).length > MAX_DATA) return { error: "Data halaman tidak valid." };

  const saved = readPageScalev(page.scalev);
  const slug = String(input.slug ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  if (!slug) return { error: "Isi slug halaman Scalev." };
  const variantIds = ints(input.variantIds);
  const bundleIds = ints(input.bundleIds);
  const withForm = variantIds.length + bundleIds.length > 0;
  const storeId = saved.storeId ?? (input.storeId ? Number(input.storeId) : null);
  if (withForm && !storeId) return { error: "Pilih toko Scalev untuk form order." };
  const afterSubmit: AfterSubmit = (["success_page", "direct_to_whatsapp", "order_page"] as const).includes(input.afterSubmit) ? input.afterSubmit : "success_page";
  const form: OrderFormOptions = {
    title: String(input.form?.title ?? "").slice(0, 120) || DEFAULT_FORM.title,
    buttonText: String(input.form?.buttonText ?? "").slice(0, 60) || DEFAULT_FORM.buttonText,
    accent: String(input.form?.accent ?? DEFAULT_FORM.accent),
    askEmail: !!input.form?.askEmail,
    compare: Object.fromEntries(
      Object.entries(input.form?.compare ?? {})
        .filter(([k, v]) => /^[vb]\d+$/.test(k) && Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 1e9)
        .map(([k, v]) => [k, Math.round(Number(v))]),
    ),
    couriers: (Array.isArray(input.form?.couriers) ? input.form.couriers : [])
      .map((c) => String(c).trim().toLowerCase())
      .filter((c) => /^[a-z0-9_-]{2,20}$/.test(c))
      .slice(0, 10),
    shipPromo: (() => {
      const sp = input.form?.shipPromo;
      const code = String(sp?.code ?? "").toUpperCase().replace(/\s+/g, "");
      if (!sp || !/^[A-Z0-9_-]{3,40}$/.test(code)) return null;
      const max = Math.max(0, Math.round(Number(sp.max) || 0));
      return { code, max, javaOnly: !!sp.javaOnly, codFullOnly: !!sp.codFullOnly };
    })(),
  };
  const fbPixelIds = ints(input.fbPixelIds);
  const tiktokPixelIds = ints(input.tiktokPixelIds);
  const ev = input.submitEvent && TIKTOK_EVENT[input.submitEvent] ? input.submitEvent : "";

  const doc = await buildExportHtml(page.brand, data, {
    target: "scalev",
    form: withForm ? form : null,
    waToOrder: !!input.waToOrder,
    title: page.title,
    description: "",
  });

  const display: Record<string, unknown> = {
    render_mode: "html_mode",
    html_document: doc.html,
    csp_policy: {
      img_src: [doc.imgOrigin],
      ...(doc.usesFont ? { style_src: ["https://fonts.googleapis.com"] } : {}),
    },
    meta: { lang: "id", title: page.title, isDisabledSearchEngineCrawler: page.noindex },
    fb_pixel_ids: fbPixelIds,
    tiktok_pixel_ids: tiktokPixelIds,
    kwai_client_pixel_ids: [],
    kwai_server_pixel_ids: [],
    onload_fb_events: fbPixelIds.length ? ["PageView", "ViewContent"] : [],
    onload_tiktok_events: tiktokPixelIds.length ? ["ViewContent"] : [],
    onload_kwai_client_events: [],
    onload_kwai_server_events: [],
    fb_events_onload_parameters: {},
    tiktok_events_onload_parameters: {},
    kwai_client_events_onload_parameters: {},
    kwai_server_events_onload_parameters: {},
    form_display: withForm
      ? {
          store_id: storeId,
          variant_ids: variantIds,
          bundle_price_option_ids: bundleIds,
          after_submit_event: afterSubmit,
          onsubmit_fb_events: ev && fbPixelIds.length ? [ev] : [],
          onsubmit_tiktok_events: ev && tiktokPixelIds.length ? [TIKTOK_EVENT[ev]] : [],
          onsubmit_kwai_client_events: [],
          onsubmit_kwai_server_events: [],
          fb_events_onsubmit_parameters: {},
          tiktok_events_onsubmit_parameters: {},
          kwai_client_events_onsubmit_parameters: {},
          kwai_server_events_onsubmit_parameters: {},
        }
      : null,
  };

  let scalevPageId = saved.pageId ?? null;
  let created = false;
  let published = !!saved.published;
  try {
    if (scalevPageId) {
      try {
        // The page may have been published or edited in the Scalev dashboard since the last push.
        const live = await getPage(key, scalevPageId);
        published = !!live.is_published;
        const rev = await latestTrackingRevision(key, scalevPageId);
        const d = await createDisplay(key, scalevPageId, rev ? { ...display, tracking_config_revision: rev } : display);
        if (input.publish) {
          await updatePage(key, scalevPageId, { is_published: true, current_page_display_id: d.id, ...(slug !== saved.slug ? { slug } : {}) });
          published = true;
        } else if (slug !== saved.slug) {
          await updatePage(key, scalevPageId, { slug });
        }
      } catch (e) {
        // Deleted on Scalev: start over with a new page.
        if (e instanceof ScalevError && e.status === 404) scalevPageId = null;
        else throw e;
      }
    }
    if (!scalevPageId) {
      const p = await createPage(key, {
        name: page.title,
        slug,
        is_published: !!input.publish,
        ...(withForm && storeId ? { store_id: storeId } : {}),
        page_display: display,
      });
      scalevPageId = p.id;
      created = true;
      published = !!input.publish;
    }
  } catch (e) {
    if (e instanceof ScalevError && e.status === 409) return { error: `Scalev menolak: ${e.message}. Kalau soal slug, ganti slug-nya.` };
    return { error: `Scalev menolak: ${msg(e)}` };
  }

  const next: PageScalev = {
    pageId: scalevPageId!,
    slug,
    storeId: withForm ? (storeId ?? undefined) : saved.storeId,
    variantIds,
    bundleIds,
    fbPixelIds,
    tiktokPixelIds,
    afterSubmit,
    formTitle: form.title,
    sentAt: new Date().toISOString(),
    published,
    form,
    waToOrder: !!input.waToOrder,
    submitEvent: ev,
  };
  await prisma.page.update({ where: { id: page.id }, data: { scalev: next as object } });
  await writeAuditLog({
    userId,
    brandId: page.brandId,
    action: "page.scalev_push",
    targetType: "page",
    targetId: page.id,
    meta: { scalevPageId, created, publish: !!input.publish, withForm },
  });
  return { ok: true, created, published, scalevPageId: scalevPageId!, slug, warnings: doc.warnings };
}
