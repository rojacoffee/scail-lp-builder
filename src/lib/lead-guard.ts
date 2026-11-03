import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

// Lead guard: per-brand rules that hold suspicious form posts back (status
// SUSPECT) instead of notifying the team. Nothing is deleted; a held lead can be
// released from the inbox. The honeypot (bots filling a hidden field) stays a
// separate, silent SPAM path.

export const LeadGuardSchema = z.object({
  enabled: z.boolean().default(true),
  /** Shorter names are rejected at submit with a message (not stored). */
  minNameLen: z.number().int().min(0).max(20).default(2),
  /** Leads from the same number within an hour beyond this are held. 0 = no limit. */
  perPhonePerHour: z.number().int().min(0).max(50).default(1),
  /** Leads from the same sender (IP) within an hour beyond this are held. 0 = no limit.
   *  Kept loose: mobile carriers put many people behind one IP. */
  perIpPerHour: z.number().int().min(0).max(200).default(10),
  /** Forms sent faster than this after the page opened are held. 0 = off. */
  minFillSeconds: z.number().int().min(0).max(60).default(3),
  blockedPhones: z.array(z.string().max(20)).max(500).default([]),
  blockedIpHashes: z.array(z.string().max(64)).max(500).default([]),
});
export type LeadGuard = z.infer<typeof LeadGuardSchema>;

export function readGuard(raw: unknown): LeadGuard {
  const parsed = LeadGuardSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  return parsed.success ? parsed.data : LeadGuardSchema.parse({});
}

/** HMAC of the sender IP: lets us count and block senders without storing their IP. */
export function hashIp(ip: string): string | null {
  if (!ip || ip === "unknown") return null;
  const secret = process.env.SECRET_KEY ?? "";
  return createHmac("sha256", `ip:${secret}`).update(ip).digest("hex").slice(0, 32);
}

export const FLAG_LABEL: Record<string, string> = {
  duplicate_phone: "Nomor yang sama sudah mengirim dalam 1 jam terakhir",
  ip_limit: "Terlalu banyak kiriman dari pengirim yang sama dalam 1 jam",
  too_fast: "Form diisi terlalu cepat (kemungkinan bot)",
  blocked_phone: "Nomor ada di daftar blokir",
  blocked_sender: "Pengirim ada di daftar blokir",
  held: "Sudah ditahan sejak langkah 1",
};

/**
 * Why this lead should be held, or null when it looks fine. `excludeLeadId` is
 * the partial lead being completed, so it does not count as its own duplicate.
 */
export async function guardReason(
  guard: LeadGuard,
  brandId: string,
  input: { phone: string | null; ipHash: string | null; fillMs: number | null; excludeLeadId?: string | null; countPartial?: boolean },
): Promise<string | null> {
  if (!guard.enabled) return null;
  if (input.phone && guard.blockedPhones.includes(input.phone)) return "blocked_phone";
  if (input.ipHash && guard.blockedIpHashes.includes(input.ipHash)) return "blocked_sender";
  if (guard.minFillSeconds > 0 && input.fillMs !== null && input.fillMs < guard.minFillSeconds * 1000) return "too_fast";
  const since = new Date(Date.now() - 60 * 60_000);
  const notThis = input.excludeLeadId ? { id: { not: input.excludeLeadId } } : {};
  // Step-1 posts count too when judging another step-1 post, so a flood of partials is held as well.
  const counted = { status: { notIn: input.countPartial ? ["SPAM" as const] : ["SPAM" as const, "PARTIAL" as const] } };
  if (guard.perPhonePerHour > 0 && input.phone) {
    const n = await prisma.lead.count({ where: { brandId, phone: input.phone, createdAt: { gte: since }, ...counted, ...notThis } });
    if (n >= guard.perPhonePerHour) return "duplicate_phone";
  }
  if (guard.perIpPerHour > 0 && input.ipHash) {
    const n = await prisma.lead.count({ where: { brandId, ipHash: input.ipHash, createdAt: { gte: since }, ...counted, ...notThis } });
    if (n >= guard.perIpPerHour) return "ip_limit";
  }
  return null;
}
