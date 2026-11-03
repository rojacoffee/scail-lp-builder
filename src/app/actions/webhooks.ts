"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_WEBHOOKS, WEBHOOK_EVENTS, checkWebhookUrl, newWebhookSecret, sendTestWebhook } from "@/lib/webhooks";

type Result = { error?: string; ok?: string; secret?: string };

async function hookForUser(webhookId: string) {
  const hook = await prisma.webhook.findUnique({ where: { id: webhookId }, include: { brand: { select: { id: true, slug: true, name: true } } } });
  if (!hook) return null;
  const user = await getUserForBrand(hook.brandId);
  return user ? { hook, user } : null;
}

const Events = z.array(z.enum(WEBHOOK_EVENTS)).min(1, "Pilih minimal satu event.");

export async function createWebhookAction(brandId: string, url: string, events: string[]): Promise<Result> {
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const checked = checkWebhookUrl(url);
  if ("error" in checked) return { error: checked.error };
  const ev = Events.safeParse(events);
  if (!ev.success) return { error: ev.error.issues[0]?.message ?? "Event tidak valid." };
  if ((await prisma.webhook.count({ where: { brandId } })) >= MAX_WEBHOOKS) return { error: `Maksimal ${MAX_WEBHOOKS} webhook per brand.` };
  const secret = newWebhookSecret();
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId }, select: { slug: true } });
  const hook = await prisma.webhook.create({ data: { brandId, url: checked.url.toString(), secretEnc: encryptSecret(secret), events: ev.data } });
  await writeAuditLog({ userId: user.id, brandId, action: "webhook.create", targetType: "webhook", targetId: hook.id, meta: { host: checked.url.hostname, events: ev.data } });
  revalidatePath(`/app/b/${brand.slug}/settings`);
  return { ok: "Webhook ditambahkan.", secret };
}

export async function updateWebhookAction(webhookId: string, patch: { active?: boolean; events?: string[] }): Promise<Result> {
  const r = await hookForUser(webhookId);
  if (!r) return { error: "Tidak diizinkan." };
  const data: { active?: boolean; events?: ("lead.created" | "lead.partial")[] } = {};
  if (typeof patch.active === "boolean") data.active = patch.active;
  if (patch.events) {
    const ev = Events.safeParse(patch.events);
    if (!ev.success) return { error: ev.error.issues[0]?.message ?? "Event tidak valid." };
    data.events = ev.data;
  }
  await prisma.webhook.update({ where: { id: webhookId }, data });
  await writeAuditLog({ userId: r.user.id, brandId: r.hook.brandId, action: "webhook.update", targetType: "webhook", targetId: webhookId, meta: data });
  revalidatePath(`/app/b/${r.hook.brand.slug}/settings`);
  return { ok: "Tersimpan." };
}

export async function deleteWebhookAction(webhookId: string): Promise<Result> {
  const r = await hookForUser(webhookId);
  if (!r) return { error: "Tidak diizinkan." };
  await prisma.webhook.delete({ where: { id: webhookId } });
  await writeAuditLog({ userId: r.user.id, brandId: r.hook.brandId, action: "webhook.delete", targetType: "webhook", targetId: webhookId });
  revalidatePath(`/app/b/${r.hook.brand.slug}/settings`);
  return { ok: "Webhook dihapus." };
}

/** New secret; the old one stops working at once. */
export async function rotateWebhookSecretAction(webhookId: string): Promise<Result> {
  const r = await hookForUser(webhookId);
  if (!r) return { error: "Tidak diizinkan." };
  const secret = newWebhookSecret();
  await prisma.webhook.update({ where: { id: webhookId }, data: { secretEnc: encryptSecret(secret) } });
  await writeAuditLog({ userId: r.user.id, brandId: r.hook.brandId, action: "webhook.rotate_secret", targetType: "webhook", targetId: webhookId });
  revalidatePath(`/app/b/${r.hook.brand.slug}/settings`);
  return { ok: "Secret baru dibuat.", secret };
}

export async function revealWebhookSecretAction(webhookId: string): Promise<Result> {
  const r = await hookForUser(webhookId);
  if (!r) return { error: "Tidak diizinkan." };
  const secret = decryptSecret(r.hook.secretEnc);
  return secret ? { secret } : { error: "Secret tidak bisa dibaca. Buat secret baru." };
}

export async function testWebhookAction(webhookId: string): Promise<Result> {
  const r = await hookForUser(webhookId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`webhook-test:${webhookId}`, 10, 10 * 60_000).ok) return { error: "Terlalu sering. Coba lagi beberapa menit lagi." };
  const res = await sendTestWebhook(r.hook);
  revalidatePath(`/app/b/${r.hook.brand.slug}/settings`);
  return res.ok ? { ok: `Terkirim (HTTP ${res.status}).` } : { error: `Gagal: ${res.error ?? `HTTP ${res.status}`}` };
}
