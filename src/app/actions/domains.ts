"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { invalidateBrandCache } from "@/lib/site";
import { addDomain, addSaasDomain, checkDomain, checkSaasDomain, confirmDomain, invalidateHostCache, removeDomain, removeSaasDomain } from "@/lib/domains";

export type DomainState = { error?: string; ok?: string } | undefined;

async function brandAccess(brandId: string) {
  const user = await getUserForBrand(brandId);
  if (!user) return null;
  const brand = await prisma.brand.findUnique({ where: { id: brandId } });
  return brand ? { user, brand } : null;
}

async function domainAccess(domainId: string) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId }, include: { brand: true } });
  if (!domain) return null;
  const user = await getUserForBrand(domain.brandId);
  return user ? { user, domain } : null;
}

export async function addDomainAction(_prev: DomainState, formData: FormData): Promise<DomainState> {
  const brandId = String(formData.get("brandId") ?? "");
  const r = await brandAccess(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`domain-add:${brandId}`, 5, 60 * 60_000).ok) return { error: "Terlalu sering menambah domain. Coba lagi nanti." };
  const homePageId = String(formData.get("homePageId") ?? "") || null;
  if (homePageId && !(await prisma.page.findFirst({ where: { id: homePageId, brandId } }))) return { error: "Halaman tidak valid." };

  const mode = formData.get("mode") === "cname" ? "cname" : "ns";
  // CNAME mode needs Cloudflare for SaaS on scail.id (backlog until enabled).
  if (mode === "cname" && process.env.SAAS_ENABLED !== "true") return { error: "Mode CNAME belum tersedia. Pakai mode nameserver." };
  const hostname = String(formData.get("hostname") ?? "");
  const res =
    mode === "cname"
      ? await addSaasDomain(brandId, hostname, homePageId)
      : await addDomain(brandId, hostname, homePageId, { isSuperAdmin: r.user.platformRole === "SUPER_ADMIN" });
  if ("error" in res) return { error: res.error };
  await writeAuditLog({ userId: r.user.id, brandId, action: "domain.add", targetType: "domain", targetId: res.domain.id, meta: { hostname: res.domain.hostname, zone: res.domain.zoneName } });
  revalidatePath(`/app/b/${r.brand.slug}/domains`);
  return {
    ok:
      mode === "cname"
        ? `${res.domain.hostname} ditambahkan. Tambahkan record CNAME di bawah pada DNS domain kamu.`
        : `${res.domain.hostname} ditambahkan. Cek record DNS lama di bawah sebelum lanjut.`,
  };
}

export async function confirmDomainAction(domainId: string): Promise<DomainState> {
  const r = await domainAccess(domainId);
  if (!r) return { error: "Tidak diizinkan." };
  const res = await confirmDomain(domainId);
  await writeAuditLog({ userId: r.user.id, brandId: r.domain.brandId, action: "domain.confirm", targetType: "domain", targetId: domainId, meta: { hostname: r.domain.hostname } });
  revalidatePath(`/app/b/${r.domain.brand.slug}/domains`);
  return "error" in res && res.error ? { error: res.error } : { ok: "Record siap. Sekarang ganti nameserver di registrar domain." };
}

export async function checkDomainAction(domainId: string): Promise<DomainState> {
  const r = await domainAccess(domainId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`domain-check:${domainId}`, 12, 60 * 60_000).ok) return { error: "Terlalu sering dicek. Coba lagi beberapa menit lagi." };
  const res = r.domain.kind === "SAAS" ? await checkSaasDomain(domainId) : await checkDomain(domainId);
  revalidatePath(`/app/b/${r.domain.brand.slug}/domains`);
  if ("error" in res && res.error) return { error: res.error };
  if (res.domain?.status === "ACTIVE") {
    invalidateBrandCache(r.domain.brand.slug);
    return { ok: `${r.domain.hostname} aktif.` };
  }
  return {
    ok:
      r.domain.kind === "SAAS"
        ? "Belum aktif. Pastikan CNAME sudah ditambahkan; verifikasi biasanya beberapa menit."
        : "Belum aktif. Perubahan nameserver bisa butuh beberapa menit sampai 24 jam.",
  };
}

export async function setDomainHomeAction(domainId: string, homePageId: string): Promise<void> {
  const r = await domainAccess(domainId);
  if (!r) return;
  const page = homePageId ? await prisma.page.findFirst({ where: { id: homePageId, brandId: r.domain.brandId } }) : null;
  await prisma.domain.update({ where: { id: domainId }, data: { homePageId: page?.id ?? null } });
  invalidateHostCache();
  invalidateBrandCache(r.domain.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.domain.brandId, action: "domain.set_home", targetType: "domain", targetId: domainId, meta: { homePageId: page?.id ?? null } });
  revalidatePath(`/app/b/${r.domain.brand.slug}/domains`);
}

/** Make this domain the brand's canonical address for search engines. */
export async function setPrimaryDomainAction(domainId: string): Promise<void> {
  const r = await domainAccess(domainId);
  if (!r || r.domain.status !== "ACTIVE") return;
  await prisma.$transaction([
    prisma.domain.updateMany({ where: { brandId: r.domain.brandId }, data: { isPrimary: false } }),
    prisma.domain.update({ where: { id: domainId }, data: { isPrimary: true } }),
  ]);
  invalidateBrandCache(r.domain.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.domain.brandId, action: "domain.set_primary", targetType: "domain", targetId: domainId, meta: { hostname: r.domain.hostname } });
  revalidatePath(`/app/b/${r.domain.brand.slug}/domains`);
}

export async function removeDomainAction(domainId: string): Promise<DomainState> {
  const r = await domainAccess(domainId);
  if (!r) return { error: "Tidak diizinkan." };
  const res = r.domain.kind === "SAAS" ? await removeSaasDomain(domainId) : await removeDomain(domainId);
  invalidateBrandCache(r.domain.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.domain.brandId, action: "domain.remove", targetType: "domain", targetId: domainId, meta: { hostname: r.domain.hostname } });
  revalidatePath(`/app/b/${r.domain.brand.slug}/domains`);
  return "error" in res && res.error ? { error: res.error } : { ok: "Domain dilepas." };
}
