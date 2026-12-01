"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { clicksAround, createOrder, findClickByCodes, OrderWaSchema, sendOrderPurchase, type ClickCard, type OrderInputValue } from "@/lib/wa-orders";

export type { ClickCard };

async function brandFor(brandId: string) {
  const user = await getUserForBrand(brandId);
  if (!user) return null;
  const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { id: true, slug: true } });
  return brand ? { user, brand } : null;
}

export async function findWaClickAction(brandId: string, codes: string[]): Promise<{ error?: string; click?: ClickCard | null }> {
  if (!(await brandFor(brandId))) return { error: "Tidak diizinkan." };
  return { click: await findClickByCodes(brandId, codes) };
}

export async function listWaClicksAction(brandId: string, chatAtLocal: string): Promise<{ error?: string; clicks?: ClickCard[] }> {
  if (!(await brandFor(brandId))) return { error: "Tidak diizinkan." };
  const clicks = await clicksAround(brandId, chatAtLocal);
  return clicks ? { clicks } : { error: "Jam chat tidak valid." };
}

export async function createWaOrderAction(brandId: string, input: OrderInputValue): Promise<{ error?: string; ok?: string; capi?: string }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`wa-order:${r.user.id}`, 120, 60 * 60_000).ok) return { error: "Terlalu banyak order dalam satu jam. Coba lagi nanti." };
  const res = await createOrder(brandId, input, { userId: r.user.id });
  if (res.orderId) await writeAuditLog({ userId: r.user.id, brandId, action: "wa_order.create", targetType: "wa_order", targetId: res.orderId });
  revalidatePath(`/app/b/${r.brand.slug}/orders`);
  return { error: res.error, ok: res.ok, capi: res.capi };
}

async function orderFor(orderId: string) {
  const order = await prisma.waOrder.findUnique({ where: { id: orderId }, include: { brand: { select: { slug: true } } } });
  if (!order) return null;
  const user = await getUserForBrand(order.brandId);
  return user ? { order, user } : null;
}

export async function resendWaOrderAction(orderId: string): Promise<{ error?: string; ok?: string }> {
  const r = await orderFor(orderId);
  if (!r) return { error: "Tidak diizinkan." };
  if (r.order.capiStatus === "SENT") return { error: "Purchase order ini sudah terkirim." };
  if (!rateLimit(`wa-resend:${orderId}`, 5, 60 * 60_000).ok) return { error: "Terlalu sering. Coba lagi nanti." };
  const res = await sendOrderPurchase(orderId);
  revalidatePath(`/app/b/${r.order.brand.slug}/orders`);
  return res.status === "SENT" ? { ok: "Purchase terkirim ke Meta." } : { error: res.error ?? "Gagal." };
}

/** Cancelling never sends anything to Meta; a Purchase already sent stays in Meta. */
export async function cancelWaOrderAction(orderId: string): Promise<{ error?: string; ok?: string }> {
  const r = await orderFor(orderId);
  if (!r) return { error: "Tidak diizinkan." };
  await prisma.waOrder.update({ where: { id: orderId }, data: { status: "CANCELLED" } });
  await writeAuditLog({ userId: r.user.id, brandId: r.order.brandId, action: "wa_order.cancel", targetType: "wa_order", targetId: orderId });
  revalidatePath(`/app/b/${r.order.brand.slug}/orders`);
  return { ok: r.order.capiStatus === "SENT" ? "Order dibatalkan. Purchase yang sudah terkirim tetap tercatat di Meta." : "Order dibatalkan." };
}

export async function saveOrderWaSettingsAction(brandId: string, input: { enabled: boolean; addToBuyers: boolean }): Promise<{ error?: string; ok?: string }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const parsed = OrderWaSchema.safeParse(input);
  if (!parsed.success) return { error: "Isian tidak valid." };
  await prisma.brand.update({ where: { id: brandId }, data: { orderWa: parsed.data } });
  // The page markup carries the on/off flag.
  const { invalidateBrandCache } = await import("@/lib/site");
  invalidateBrandCache(r.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId, action: "wa_order.settings", meta: parsed.data });
  revalidatePath(`/app/b/${r.brand.slug}/orders`);
  return { ok: "Pengaturan Order WA tersimpan." };
}

/* --------------------------------------------------------------- CS links */

const csUrl = (token: string) => `https://${process.env.APP_HOST || "lp.scail.id"}/cs/${token}`;

/** New CS link; the PIN is shown once (only its hash is stored). */
export async function createCsLinkAction(brandId: string, label: string): Promise<{ error?: string; url?: string; pin?: string }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  if ((await prisma.csLink.count({ where: { brandId, active: true } })) >= 10) return { error: "Maksimal 10 link CS aktif." };
  const { createCsLink } = await import("@/lib/cs-links");
  const link = await createCsLink(brandId, label.trim() || "CS");
  await writeAuditLog({ userId: r.user.id, brandId, action: "cs_link.create", targetType: "cs_link", targetId: link.id });
  revalidatePath(`/app/b/${r.brand.slug}/orders`);
  return { url: csUrl(link.token), pin: link.pin };
}

async function csLinkFor(linkId: string) {
  const link = await prisma.csLink.findUnique({ where: { id: linkId }, include: { brand: { select: { slug: true } } } });
  if (!link) return null;
  const user = await getUserForBrand(link.brandId);
  return user ? { link, user } : null;
}

/** New PIN; every device that unlocked the link has to enter it again. */
export async function resetCsPinAction(linkId: string): Promise<{ error?: string; pin?: string }> {
  const r = await csLinkFor(linkId);
  if (!r) return { error: "Tidak diizinkan." };
  const { newPin } = await import("@/lib/cs-links");
  const { hashPassword } = await import("@/lib/password");
  const pin = newPin();
  await prisma.csLink.update({ where: { id: linkId }, data: { pinHash: await hashPassword(pin) } });
  await writeAuditLog({ userId: r.user.id, brandId: r.link.brandId, action: "cs_link.reset_pin", targetType: "cs_link", targetId: linkId });
  return { pin };
}

export async function revokeCsLinkAction(linkId: string): Promise<{ error?: string; ok?: string }> {
  const r = await csLinkFor(linkId);
  if (!r) return { error: "Tidak diizinkan." };
  await prisma.csLink.update({ where: { id: linkId }, data: { active: false } });
  await writeAuditLog({ userId: r.user.id, brandId: r.link.brandId, action: "cs_link.revoke", targetType: "cs_link", targetId: linkId });
  revalidatePath(`/app/b/${r.link.brand.slug}/orders`);
  return { ok: "Link dicabut. CS yang memakainya tidak bisa masuk lagi." };
}
