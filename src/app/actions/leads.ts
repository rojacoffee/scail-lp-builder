"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { createHash, randomBytes } from "node:crypto";
import { LEAD_STATUSES } from "@/lib/lead-status";
import { rateLimit } from "@/lib/rate-limit";
import { sendRecipientConfirmation } from "@/lib/email";

async function leadForUser(leadId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { brand: true } });
  if (!lead) return null;
  const user = await getUserForBrand(lead.brandId);
  return user ? { lead, user } : null;
}

export async function setLeadStatusAction(leadId: string, status: string): Promise<void> {
  const parsed = z.enum(LEAD_STATUSES).safeParse(status);
  if (!parsed.success) return;
  const r = await leadForUser(leadId);
  if (!r) return;
  await prisma.lead.update({ where: { id: leadId }, data: { status: parsed.data } });
  await writeAuditLog({ userId: r.user.id, brandId: r.lead.brandId, action: "lead.status", targetType: "lead", targetId: leadId, meta: { status: parsed.data } });
  revalidatePath(`/app/b/${r.lead.brand.slug}/leads`, "layout");
}

export async function addLeadNoteAction(_prev: { error?: string } | undefined, formData: FormData): Promise<{ error?: string; ok?: boolean }> {
  const leadId = String(formData.get("leadId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Catatan masih kosong." };
  if (body.length > 2000) return { error: "Catatan maksimal 2000 karakter." };
  const r = await leadForUser(leadId);
  if (!r) return { error: "Tidak diizinkan." };
  await prisma.leadNote.create({ data: { leadId, userId: r.user.id, body } });
  // Contacting a lead is the usual first note; move NEW leads along.
  if (r.lead.status === "NEW") await prisma.lead.update({ where: { id: leadId }, data: { status: "CONTACTED" } });
  revalidatePath(`/app/b/${r.lead.brand.slug}/leads`, "layout");
  return { ok: true };
}

export async function bulkSetLeadStatusAction(brandId: string, leadIds: string[], status: string): Promise<{ error?: string; count?: number }> {
  const parsed = z.enum(LEAD_STATUSES).safeParse(status);
  if (!parsed.success || leadIds.length === 0 || leadIds.length > 500) return { error: "Data tidak valid." };
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });
  // brandId in the filter keeps the update inside this brand even if foreign ids are sent.
  const res = await prisma.lead.updateMany({ where: { id: { in: leadIds }, brandId }, data: { status: parsed.data } });
  await writeAuditLog({ userId: user.id, brandId, action: "lead.bulk_status", meta: { status: parsed.data, count: res.count } });
  revalidatePath(`/app/b/${brand.slug}/leads`, "layout");
  return { count: res.count };
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

/**
 * Who gets an email when a lead comes in (PRD FR-14b). Max 5 addresses; each
 * new address must confirm by email before it receives anything.
 */
export async function saveLeadNotifyAction(brandId: string, raw: string): Promise<{ error?: string; ok?: string }> {
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const emails = [...new Set(raw.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const bad = emails.filter((e) => !EMAIL_RE.test(e));
  if (bad.length) return { error: `Email tidak valid: ${bad.join(", ")}` };
  if (emails.length > 5) return { error: "Maksimal 5 email penerima." };

  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });
  const existing = await prisma.notifyRecipient.findMany({ where: { brandId } });
  await prisma.notifyRecipient.deleteMany({ where: { brandId, email: { notIn: emails } } });
  const fresh = emails.filter((e) => !existing.some((x) => x.email === e));
  // Saving again resends to addresses that never confirmed, but only once their last
  // email is over an hour old (a failed send, or a link that went unused), so a
  // fresh link is not replaced by every save.
  const staleBefore = Date.now() - 60 * 60_000;
  const unconfirmed = existing.filter((x) => !x.confirmedAt && emails.includes(x.email) && x.createdAt.getTime() < staleBefore);
  const toSend = [...fresh.map((email) => ({ email, id: null as string | null })), ...unconfirmed.map((x) => ({ email: x.email, id: x.id }))];

  let failed = 0;
  let limited = 0;
  for (const { email, id } of toSend) {
    // Charged per email sent: per brand, and per address across all brands (so remove/re-add cannot resend).
    if (!rateLimit(`notify-confirm:${brandId}`, 10, 60 * 60_000).ok || !rateLimit(`notify-addr:${email}`, 3, 24 * 60 * 60_000).ok) {
      limited++;
      continue;
    }
    const token = randomBytes(24).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    // createdAt restarts the link's validity window.
    if (id) await prisma.notifyRecipient.update({ where: { id }, data: { tokenHash, createdAt: new Date() } });
    else await prisma.notifyRecipient.create({ data: { brandId, email, tokenHash } });
    if (!(await sendRecipientConfirmation(email, brand.name, token)).ok) failed++;
  }
  await writeAuditLog({ userId: user.id, brandId, action: "lead.notify_emails", meta: { count: emails.length, added: fresh.length } });
  revalidatePath(`/app/b/${brand.slug}/leads`);
  if (limited) return { error: `${limited} alamat belum dikirimi konfirmasi karena batas pengiriman. Coba lagi besok.` };
  if (failed) return { error: `${failed} email konfirmasi gagal terkirim. Coba simpan ulang.` };
  if (!emails.length) return { ok: "Notifikasi email dimatikan." };
  return { ok: toSend.length ? `Email konfirmasi dikirim ke ${toSend.length} alamat. Notifikasi aktif setelah dikonfirmasi.` : "Tersimpan." };
}
