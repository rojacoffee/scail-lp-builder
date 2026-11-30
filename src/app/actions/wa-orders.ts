"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { normalizeWaNumber } from "@/blocks/action";
import { isWaCode } from "@/lib/wa-code";
import { OrderWaSchema, readOrderWa, sendOrderPurchase } from "@/lib/wa-orders";

export type ClickCard = {
  id: string;
  at: string;
  atIso: string;
  page: string;
  campaign: string | null;
  content: string | null;
  source: string | null;
  device: string | null;
  orders: number;
};

const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const DEVICE: Record<string, string> = { m: "HP", t: "Tablet", d: "Desktop" };

function card(c: { id: string; createdAt: Date; utm: unknown; device: string | null; page: { title: string }; _count: { orders: number } }): ClickCard {
  const u = (c.utm ?? {}) as Record<string, string>;
  return {
    id: c.id,
    at: fmt(c.createdAt),
    atIso: c.createdAt.toISOString(),
    page: c.page.title,
    campaign: u.campaign || null,
    content: u.content || null,
    source: u.source || null,
    device: c.device ? DEVICE[c.device] ?? c.device : null,
    orders: c._count.orders,
  };
}
const CLICK_SELECT = { id: true, createdAt: true, utm: true, device: true, page: { select: { title: true } }, _count: { select: { orders: { where: { status: "PAID" as const } } } } };

async function brandFor(brandId: string) {
  const user = await getUserForBrand(brandId);
  if (!user) return null;
  const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { id: true, slug: true, orderWa: true } });
  return brand ? { user, brand } : null;
}

/** Codes read from a pasted message → the click they belong to (first match). */
export async function findWaClickAction(brandId: string, codes: string[]): Promise<{ error?: string; click?: ClickCard | null }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const valid = codes.filter(isWaCode).slice(0, 4);
  if (valid.length === 0) return { click: null };
  const click = await prisma.waClick.findFirst({ where: { brandId, code: { in: valid } }, select: CLICK_SELECT });
  return { click: click ? card(click) : null };
}

/** WhatsApp clicks within 30 minutes before (and 5 after) the time the chat came in. */
export async function listWaClicksAction(brandId: string, chatAtLocal: string): Promise<{ error?: string; clicks?: ClickCard[] }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const m = chatAtLocal.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
  if (!m) return { error: "Jam chat tidak valid." };
  const at = new Date(`${m[1]}T${m[2]}:00+07:00`);
  const clicks = await prisma.waClick.findMany({
    where: { brandId, createdAt: { gte: new Date(at.getTime() - 30 * 60_000), lte: new Date(at.getTime() + 5 * 60_000) } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: CLICK_SELECT,
  });
  return { clicks: clicks.map(card) };
}

const OrderInput = z.object({
  clickId: z.string().max(40).nullable(),
  match: z.enum(["CODE", "TIME", "NONE"]),
  phone: z.string().trim().min(1, "Isi nomor WA pembeli.").max(30),
  name: z.string().trim().max(80).optional(),
  city: z.string().trim().max(60).optional(),
  value: z.coerce.number().int("Nilai order harus angka bulat.").min(1, "Isi nilai order.").max(10_000_000_000, "Nilai order terlalu besar."),
  items: z.string().trim().max(200).optional(),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Tanggal bayar tidak valid."),
});

export async function createWaOrderAction(brandId: string, input: z.input<typeof OrderInput>): Promise<{ error?: string; ok?: string; capi?: string }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`wa-order:${r.user.id}`, 120, 60 * 60_000).ok) return { error: "Terlalu banyak order dalam satu jam. Coba lagi nanti." };
  const parsed = OrderInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Isian tidak valid." };
  const d = parsed.data;
  const phone = normalizeWaNumber(d.phone);
  if (phone.length < 9 || phone.length > 15) return { error: "Nomor WA pembeli tidak valid." };
  const paidAt = new Date(`${d.paidAt}:00+07:00`);
  if (paidAt.getTime() > Date.now() + 10 * 60_000) return { error: "Tanggal bayar tidak boleh di masa depan." };
  const click = d.clickId ? await prisma.waClick.findFirst({ where: { id: d.clickId, brandId }, select: { id: true } }) : null;
  if (d.clickId && !click) return { error: "Klik tidak ditemukan." };

  const order = await prisma.waOrder.create({
    data: {
      brandId,
      clickId: click?.id ?? null,
      matchMethod: click ? (d.match === "CODE" ? "CODE" : "TIME") : "NONE",
      buyerPhone: phone,
      buyerName: d.name || null,
      buyerCity: d.city || null,
      value: d.value,
      items: d.items || null,
      paidAt,
      createdById: r.user.id,
    },
  });
  const capi = await sendOrderPurchase(order.id);
  if (readOrderWa(r.brand.orderWa).addToBuyers && d.name) {
    await prisma.buyerProof.create({ data: { brandId, name: d.name, city: d.city || null, product: d.items || null, source: "WHATSAPP", orderedAt: paidAt } }).catch(() => {});
  }
  await writeAuditLog({ userId: r.user.id, brandId, action: "wa_order.create", targetType: "wa_order", targetId: order.id, meta: { match: order.matchMethod, value: d.value, capi: capi.status } });
  revalidatePath(`/app/b/${r.brand.slug}/orders`);
  const capiText =
    capi.status === "SENT" ? "Purchase terkirim ke Meta." : capi.status === "FAILED" ? `Purchase gagal dikirim: ${capi.error}` : `Purchase tidak dikirim: ${capi.error}`;
  return { ok: "Order tersimpan.", capi: capiText };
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
