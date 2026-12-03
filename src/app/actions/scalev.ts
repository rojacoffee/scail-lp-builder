"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptSecret } from "@/lib/crypto";
import { buildExportHtml } from "@/lib/export-html";
import { DEFAULT_FORM, type OrderFormOptions } from "@/lib/scalev-form";
import {
  ScalevError,
  createDisplay,
  createPage,
  listBundles,
  listFbPixels,
  listProducts,
  listStores,
  listTiktokPixels,
  readPageScalev,
  scalevKey,
  updatePage,
  type AfterSubmit,
  type PageScalev,
  type ScalevBundle,
  type ScalevPixel,
  type ScalevProduct,
  type ScalevStore,
} from "@/lib/scalev";
import type { PageData } from "@/blocks/render";

const MAX_DATA = 2_000_000;
const msg = (e: unknown) => (e instanceof ScalevError ? e.message : e instanceof Error && e.name === "TimeoutError" ? "Scalev tidak merespons. Coba lagi." : "Gagal menghubungi Scalev.");

/** Brand-level Scalev API key. Checked against Scalev before saving. Empty removes it. */
export async function saveScalevKeyAction(brandId: string, raw: string): Promise<{ error?: string; ok?: string }> {
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const key = String(raw ?? "").trim();
  const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { slug: true } });
  if (!brand) return { error: "Brand tidak ditemukan." };
  if (!key) {
    await prisma.brand.update({ where: { id: brandId }, data: { scalev: {} } });
    await writeAuditLog({ userId: user.id, brandId, action: "brand.scalev_key", targetType: "brand", targetId: brandId, meta: { set: false } });
    revalidatePath(`/app/b/${brand.slug}/settings`);
    return { ok: "API key Scalev dihapus." };
  }
  if (!/^(sk|rk)_[A-Za-z0-9_-]{10,200}$/.test(key)) return { error: "Format API key tidak dikenal. Key Scalev diawali sk_ atau rk_." };
  let stores: ScalevStore[];
  try {
    stores = await listStores(key);
  } catch (e) {
    return { error: `Key tidak bisa dipakai: ${msg(e)}` };
  }
  await prisma.brand.update({ where: { id: brandId }, data: { scalev: { keyEnc: encryptSecret(key), keyHint: key.slice(0, 3) + "…" + key.slice(-4) } } });
  await writeAuditLog({ userId: user.id, brandId, action: "brand.scalev_key", targetType: "brand", targetId: brandId, meta: { set: true, stores: stores.length } });
  revalidatePath(`/app/b/${brand.slug}/settings`);
  return { ok: `Terhubung ke Scalev. ${stores.length} toko terbaca: ${stores.map((s) => s.name).join(", ") || "-"}.` };
}

async function pageWithKey(pageId: string) {
  const page = await prisma.page.findUnique({ where: { id: String(pageId) }, include: { brand: true } });
  if (!page) return { error: "Halaman tidak ditemukan." } as const;
  const user = await getUserForBrand(page.brandId);
  if (!user) return { error: "Tidak diizinkan." } as const;
  const key = scalevKey(page.brand.scalev);
  if (!key) return { error: `Brand ini belum terhubung ke Scalev. Isi API key di Pengaturan brand.`, noKey: true } as const;
  return { page, user, key } as const;
}

export type ScalevCatalog = {
  stores: ScalevStore[];
  storeId: number | null;
  products: ScalevProduct[];
  bundles: ScalevBundle[];
  fbPixels: ScalevPixel[];
  tiktokPixels: ScalevPixel[];
  notes: string[];
  saved: PageScalev;
};

/** What the push dialog offers: stores, the chosen store's items, pixels, and this page's last push settings. */
export async function scalevCatalogAction(pageId: string, storeId?: number | null): Promise<{ error: string; noKey?: boolean } | ScalevCatalog> {
  const r = await pageWithKey(pageId);
  if ("error" in r) return { error: r.error!, noKey: "noKey" in r ? r.noKey : undefined };
  const saved = readPageScalev(r.page.scalev);
  const notes: string[] = [];
  let stores: ScalevStore[] = [];
  try {
    stores = await listStores(r.key);
  } catch (e) {
    return { error: msg(e) };
  }
  // A page that already has a store on Scalev cannot switch store.
  const sid = saved.storeId ?? (storeId && stores.some((s) => s.id === storeId) ? storeId : (stores[0]?.id ?? null));
  const safe = async <T,>(label: string, fn: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await fn();
    } catch (e) {
      notes.push(`${label}: ${msg(e)}`);
      return [];
    }
  };
  const [products, bundles, fbPixels, tiktokPixels] = await Promise.all([
    sid ? safe("Produk", () => listProducts(r.key, sid)) : Promise.resolve([]),
    sid ? safe("Bundle", () => listBundles(r.key, sid)) : Promise.resolve([]),
    safe("Pixel Meta", () => listFbPixels(r.key)),
    safe("Pixel TikTok", () => listTiktokPixels(r.key)),
  ]);
  return { stores, storeId: sid, products, bundles, fbPixels, tiktokPixels, notes, saved };
}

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
export async function pushToScalevAction(
  pageId: string,
  data: PageData,
  input: PushInput,
): Promise<{ error: string } | { ok: true; created: boolean; published: boolean; scalevPageId: number; slug: string; warnings: string[] }> {
  const r = await pageWithKey(pageId);
  if ("error" in r) return { error: r.error! };
  const { page, user, key } = r;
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
        const d = await createDisplay(key, scalevPageId, display);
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
    userId: user.id,
    brandId: page.brandId,
    action: "page.scalev_push",
    targetType: "page",
    targetId: page.id,
    meta: { scalevPageId, created, publish: !!input.publish, withForm },
  });
  return { ok: true, created, published, scalevPageId: scalevPageId!, slug, warnings: doc.warnings };
}
