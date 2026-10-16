"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { invalidateBrandCache } from "@/lib/site";
import { normalizeWaNumber } from "@/blocks/action";

/** Brand accounts manage their own default WhatsApp number (fallback for WA buttons and forms). */
export async function updateBrandWaAction(brandId: string, raw: string): Promise<{ error?: string; ok?: string }> {
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const value = raw.trim();
  const number = value ? normalizeWaNumber(value) : "";
  if (value && (number.length < 9 || number.length > 15)) return { error: "Nomor WhatsApp tidak valid. Contoh: 0812xxxxxxx" };
  const brand = await prisma.brand.update({ where: { id: brandId }, data: { defaultWaNumber: number || null } });
  // Published pages render this number into their WA links.
  invalidateBrandCache(brand.slug);
  await writeAuditLog({ userId: user.id, brandId, action: "brand.update_default_wa", targetType: "brand", targetId: brandId, meta: { set: !!number } });
  revalidatePath(`/app/b/${brand.slug}/settings`);
  return { ok: number ? "Nomor WhatsApp tersimpan. Halaman live ikut memakai nomor ini." : "Nomor WhatsApp default dikosongkan." };
}
