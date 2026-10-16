import type { Prisma } from "@/generated/prisma/client";
import { LEAD_STATUSES, type LeadStatusValue } from "@/lib/lead-status";

export type LeadFilters = { status: LeadStatusValue | null; q: string; page: string; from: string; to: string };

export function readLeadFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const status = one("status");
  // Real calendar dates only (2026-13-01 or 2026-02-30 would reach the query as Invalid Date).
  const date = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v ? v : "";
  return {
    status: (LEAD_STATUSES as readonly string[]).includes(status) ? (status as LeadStatusValue) : null,
    q: one("q").slice(0, 80),
    page: one("page").slice(0, 40),
    from: date(one("from")),
    to: date(one("to")),
  };
}

/** Prisma filter for a brand's leads. Spam is hidden unless asked for explicitly. */
export function leadWhere(brandId: string, f: LeadFilters): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = { brandId, status: f.status ?? { not: "SPAM" } };
  if (f.page) where.pageId = f.page;
  if (f.q) {
    const digits = f.q.replace(/\D/g, "");
    where.OR = [
      { name: { contains: f.q, mode: "insensitive" } },
      { email: { contains: f.q, mode: "insensitive" } },
      ...(digits.length >= 4 ? [{ phone: { contains: digits.replace(/^0/, "") } }] : []),
    ];
  }
  if (f.from || f.to) {
    // Dates are WIB calendar days.
    where.createdAt = {
      ...(f.from ? { gte: new Date(`${f.from}T00:00:00+07:00`) } : {}),
      ...(f.to ? { lte: new Date(`${f.to}T23:59:59.999+07:00`) } : {}),
    };
  }
  return where;
}

export function filterQuery(f: LeadFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (f.status) p.set("status", f.status);
  if (f.q) p.set("q", f.q);
  if (f.page) p.set("page", f.page);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}
