"use server";

import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-ip";
import { headers } from "next/headers";
import { verifyPassword } from "@/lib/password";
import { csLinkByToken, csSession, endCsSession, startCsSession } from "@/lib/cs-links";
import { clicksAround, createOrder, findClickByCodes, type ClickCard, type OrderInputValue } from "@/lib/wa-orders";
import { writeAuditLog } from "@/lib/audit";

// Server actions behind a CS link (no LP builder account): every call checks
// the link token and the signed PIN session.

export async function unlockCsAction(token: string, pin: string, name: string): Promise<{ error?: string; ok?: boolean }> {
  const ip = clientIp(await headers());
  if (!rateLimit(`cs-pin:${ip}`, 20, 15 * 60_000).ok || !rateLimit(`cs-pin-link:${token.slice(0, 40)}`, 10, 15 * 60_000).ok) {
    return { error: "Terlalu banyak percobaan. Tunggu 15 menit." };
  }
  if (!name.trim()) return { error: "Isi nama kamu." };
  const link = await csLinkByToken(token);
  if (!link || !/^\d{6}$/.test(pin) || !(await verifyPassword(pin, link.pinHash))) return { error: "PIN salah atau link sudah tidak aktif." };
  await startCsSession(link, token, name.trim());
  await prisma.csLink.update({ where: { id: link.id }, data: { lastUsedAt: new Date() } });
  return { ok: true };
}

export async function lockCsAction(token: string): Promise<void> {
  await endCsSession(token);
}

export async function csFindClickAction(token: string, codes: string[]): Promise<{ error?: string; click?: ClickCard | null }> {
  const s = await csSession(token);
  if (!s) return { error: "Sesi habis. Muat ulang halaman dan masukkan PIN." };
  return { click: await findClickByCodes(s.link.brandId, codes) };
}

export async function csListClicksAction(token: string, chatAtLocal: string): Promise<{ error?: string; clicks?: ClickCard[] }> {
  const s = await csSession(token);
  if (!s) return { error: "Sesi habis. Muat ulang halaman dan masukkan PIN." };
  const clicks = await clicksAround(s.link.brandId, chatAtLocal);
  return clicks ? { clicks } : { error: "Jam chat tidak valid." };
}

export async function csCreateOrderAction(token: string, input: OrderInputValue): Promise<{ error?: string; ok?: string; capi?: string }> {
  const s = await csSession(token);
  if (!s) return { error: "Sesi habis. Muat ulang halaman dan masukkan PIN." };
  if (!rateLimit(`cs-order:${s.link.id}`, 200, 60 * 60_000).ok) return { error: "Terlalu banyak order dalam satu jam. Coba lagi nanti." };
  const res = await createOrder(s.link.brandId, input, { csLinkId: s.link.id, csName: s.name });
  if (res.orderId) await writeAuditLog({ brandId: s.link.brandId, action: "wa_order.create_cs", targetType: "wa_order", targetId: res.orderId, meta: { csLink: s.link.label, cs: s.name } });
  await prisma.csLink.update({ where: { id: s.link.id }, data: { lastUsedAt: new Date() } });
  return { error: res.error, ok: res.ok, capi: res.capi };
}
