"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptSecret } from "@/lib/crypto";
import { pushPageToScalev, type PushInput, type PushResult } from "@/lib/scalev-push";
export type { PushInput, PushResult };
import {
  ScalevError,
  listBundles,
  listFbPixels,
  listProducts,
  listStores,
  listTiktokPixels,
  readPageScalev,
  scalevKey,
  type PageScalev,
  type ScalevBundle,
  type ScalevPixel,
  type ScalevProduct,
  type ScalevStore,
} from "@/lib/scalev";
import type { PageData } from "@/blocks/render";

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

/** Send the editor content to Scalev: first time creates the page, later adds a new version to the same page. */
export async function pushToScalevAction(pageId: string, data: PageData, input: PushInput): Promise<PushResult> {
  const r = await pageWithKey(pageId);
  if ("error" in r) return { error: r.error! };
  return pushPageToScalev(r.page, r.key, r.user.id, data, input);
}
