"use server";

import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { buildExportHtml, type ExportResult } from "@/lib/export-html";
import type { PageData } from "@/blocks/render";

const MAX_DATA = 2_000_000;

async function pageForUser(pageId: string) {
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: true } });
  if (!page) return null;
  const user = await getUserForBrand(page.brandId);
  return user ? { page, user } : null;
}

/** HTML of what is in the editor right now (saved or not), for another site builder. */
export async function exportHtmlAction(pageId: string, data: PageData): Promise<{ error: string } | ExportResult> {
  const r = await pageForUser(String(pageId));
  if (!r || r.page.status === "ARCHIVED") return { error: "Tidak diizinkan." };
  if (!data || typeof data !== "object" || JSON.stringify(data).length > MAX_DATA) return { error: "Data halaman tidak valid." };
  return buildExportHtml(r.page.brand, data);
}

/** The image's copy on the other platform. Empty clears it. Only https links. */
export async function setAssetExternalUrlAction(pageId: string, assetId: string, url: string): Promise<{ error?: string; ok?: boolean }> {
  const r = await pageForUser(String(pageId));
  if (!r) return { error: "Tidak diizinkan." };
  const v = String(url ?? "").trim();
  if (v) {
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      return { error: "Link gambar tidak valid." };
    }
    if (u.protocol !== "https:" || v.length > 1000 || /["'<>\s]/.test(v)) return { error: "Link gambar harus https dan tanpa spasi atau tanda kutip." };
  }
  const asset = await prisma.asset.findFirst({ where: { id: String(assetId), brandId: r.page.brandId }, select: { id: true } });
  if (!asset) return { error: "Gambar tidak ditemukan." };
  await prisma.asset.update({ where: { id: asset.id }, data: { externalUrl: v || null } });
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "asset.external_url", targetType: "asset", targetId: asset.id, meta: { set: !!v } });
  return { ok: true };
}
