"use server";

import { randomInt } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { revokeAllSessions } from "@/lib/session";
import { writeAuditLog } from "@/lib/audit";
import { RESERVED_SLUGS, SLUG_PATTERN } from "@/lib/hosts";
import { invalidateBrandCache } from "@/lib/site";
import { deleteBrandFiles } from "@/lib/storage";
import { normalizeWaNumber } from "@/blocks/action";

export type AdminState = { error?: string; ok?: string; credentials?: { username: string; password: string } } | undefined;

// No look-alike characters (0/O, 1/l/I) so passwords survive being read out on WhatsApp.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function tempPassword(length = 12): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, "Username 3-32 karakter: huruf kecil, angka, titik, minus, garis bawah.");

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SLUG_PATTERN, "Subdomain hanya huruf kecil, angka, dan minus (maks 40).")
  .refine((s) => !RESERVED_SLUGS.has(s), "Subdomain ini dipakai sistem, pilih yang lain.");

const CreateBrandSchema = z.object({
  name: z.string().trim().min(2, "Nama brand minimal 2 karakter.").max(80),
  slug: slugSchema,
  defaultWa: z.string().trim().max(20).optional(),
  // Optional: a workspace may be run by the Scail team or by accounts that already exist.
  username: usernameSchema.optional(),
  accountIds: z.array(z.string().min(1)).max(50),
});

export async function createBrandAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const admin = await requireSuperAdmin();
  const parsed = CreateBrandSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    defaultWa: formData.get("defaultWa") || undefined,
    username: String(formData.get("username") ?? "").trim() || undefined,
    accountIds: formData.getAll("accountIds").map(String),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { name, slug, defaultWa, username, accountIds } = parsed.data;

  if (await prisma.brand.findUnique({ where: { slug } })) return { error: "Subdomain sudah dipakai brand lain." };
  if (username && (await prisma.user.findUnique({ where: { username } }))) return { error: "Username sudah dipakai. Pilih akunnya di daftar akun yang sudah ada." };
  // Existing logins: operators join as operators, brand accounts as brand accounts. Super Admins see every brand anyway.
  const existing = await prisma.user.findMany({ where: { id: { in: accountIds }, active: true, platformRole: { in: ["OPERATOR", "NONE"] } } });

  const password = username ? tempPassword() : null;
  const passwordHash = password ? await hashPassword(password) : null;
  const brand = await prisma.$transaction(async (tx) => {
    const brand = await tx.brand.create({
      data: { name, slug, defaultWaNumber: defaultWa ? normalizeWaNumber(defaultWa) : null, tracking: { create: {} } },
    });
    if (username && passwordHash) {
      const user = await tx.user.create({
        data: { username, name, passwordHash, platformRole: "NONE", mustChangePassword: true },
      });
      await tx.membership.create({ data: { userId: user.id, brandId: brand.id, role: "BRAND_ACCOUNT" } });
    }
    for (const u of existing) {
      await tx.membership.create({ data: { userId: u.id, brandId: brand.id, role: u.platformRole === "OPERATOR" ? "OPERATOR" : "BRAND_ACCOUNT" } });
    }
    return brand;
  });

  await writeAuditLog({
    userId: admin.id,
    brandId: brand.id,
    action: "brand.create",
    targetType: "brand",
    targetId: brand.id,
    meta: { slug, username: username ?? null, existing: existing.map((u) => u.username) },
  });
  revalidatePath("/app", "layout");
  const access = existing.length ? ` Akses diberikan ke ${existing.map((u) => u.username).join(", ")}.` : "";
  return username && password
    ? { ok: `Brand ${name} dibuat.${access}`, credentials: { username, password } }
    : { ok: `Brand ${name} dibuat.${access}` };
}

const UpdateBrandSchema = z.object({
  brandId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  defaultWa: z.string().trim().max(20).optional(),
});

export async function updateBrandAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const admin = await requireSuperAdmin();
  const parsed = UpdateBrandSchema.safeParse({
    brandId: formData.get("brandId"),
    name: formData.get("name"),
    defaultWa: formData.get("defaultWa") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const brand = await prisma.brand.update({
    where: { id: parsed.data.brandId },
    data: { name: parsed.data.name, defaultWaNumber: parsed.data.defaultWa ? normalizeWaNumber(parsed.data.defaultWa) : null },
  });
  invalidateBrandCache(brand.slug);
  await writeAuditLog({ userId: admin.id, brandId: brand.id, action: "brand.update", targetType: "brand", targetId: brand.id });
  revalidatePath("/app", "layout");
  return { ok: "Tersimpan." };
}

export async function setBrandActiveAction(brandId: string, active: boolean): Promise<void> {
  const admin = await requireSuperAdmin();
  const brand = await prisma.brand.update({ where: { id: brandId }, data: { active } });
  invalidateBrandCache(brand.slug);
  if (!active) {
    // Deactivating a brand also locks out its account.
    const accounts = await prisma.membership.findMany({ where: { brandId, role: "BRAND_ACCOUNT" } });
    for (const m of accounts) await revokeAllSessions(m.userId);
  }
  await writeAuditLog({ userId: admin.id, brandId, action: active ? "brand.activate" : "brand.deactivate", targetType: "brand", targetId: brandId });
  revalidatePath("/app", "layout");
}

/**
 * Delete a workspace (brand) for good: pages, versions, leads, experiments,
 * analytics, uploaded files, and its brand account. The brand must be
 * deactivated and have no domains first, and the admin types its slug.
 */
export async function deleteBrandAction(brandId: string, confirmSlug: string): Promise<{ error?: string }> {
  const admin = await requireSuperAdmin();
  const brand = await prisma.brand.findUnique({
    where: { id: brandId },
    include: { domains: { select: { hostname: true } }, memberships: { include: { user: { include: { memberships: true } } } } },
  });
  if (!brand) return { error: "Workspace tidak ditemukan." };
  if (confirmSlug.trim().toLowerCase() !== brand.slug) return { error: `Ketik ${brand.slug} untuk konfirmasi.` };
  if (brand.active) return { error: "Nonaktifkan workspace ini dulu." };
  if (brand.domains.length) return { error: `Hapus domain ${brand.domains.map((d) => d.hostname).join(", ")} dulu di tab Domain.` };

  // Its brand account goes too, unless that login also belongs to another workspace or the Scail team.
  const accounts = brand.memberships
    .filter((m) => m.role === "BRAND_ACCOUNT" && m.user.platformRole === "NONE" && m.user.memberships.length === 1)
    .map((m) => m.user);
  const [pages, assets] = await Promise.all([
    prisma.page.findMany({ where: { brandId }, select: { id: true } }),
    prisma.asset.findMany({ where: { brandId }, select: { originalKey: true, variants: true } }),
  ]);
  const pageIds = pages.map((p) => p.id);

  await prisma.$transaction(async (tx) => {
    // Analytics live outside Prisma's schema, so they are not cascaded.
    await tx.$executeRaw`DELETE FROM analytics.events WHERE brand_id = ${brandId}`;
    await tx.$executeRaw`DELETE FROM analytics.page_visitors WHERE page_id = ANY(${pageIds}::text[])`;
    await tx.$executeRaw`DELETE FROM analytics.page_views WHERE page_id = ANY(${pageIds}::text[])`;
    await tx.user.deleteMany({ where: { id: { in: accounts.map((u) => u.id) } } });
    await tx.brand.delete({ where: { id: brandId } });
  });
  await deleteBrandFiles(brandId, assets);
  invalidateBrandCache(brand.slug);
  await writeAuditLog({
    userId: admin.id,
    action: "brand.delete",
    targetType: "brand",
    targetId: brandId,
    meta: { name: brand.name, slug: brand.slug, pages: pageIds.length, accounts: accounts.map((u) => u.username) },
  });
  revalidatePath("/app", "layout");
  redirect("/app/admin/brands");
}

/** Delete a login for good. Not yourself, and never the last Super Admin. */
export async function deleteUserAction(userId: string, confirmUsername: string): Promise<{ error?: string }> {
  const admin = await requireSuperAdmin();
  if (userId === admin.id) return { error: "Akun sendiri tidak bisa dihapus." };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { error: "Akun tidak ditemukan." };
  if (confirmUsername.trim().toLowerCase() !== user.username) return { error: `Ketik ${user.username} untuk konfirmasi.` };
  if (user.platformRole === "SUPER_ADMIN" && (await prisma.user.count({ where: { platformRole: "SUPER_ADMIN", active: true } })) <= 1) {
    return { error: "Ini Super Admin terakhir yang aktif." };
  }
  // Sessions, memberships and notes go with it; audit entries keep the action without the user.
  await prisma.user.delete({ where: { id: userId } });
  await writeAuditLog({ userId: admin.id, action: "user.delete", targetType: "user", targetId: userId, meta: { username: user.username, role: user.platformRole } });
  revalidatePath("/app", "layout");
  return {};
}

export async function resetPasswordAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const admin = await requireSuperAdmin();
  const userId = String(formData.get("userId") ?? "");
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { error: "Akun tidak ditemukan." };
  if (user.id === admin.id) return { error: "Ganti password sendiri lewat menu Ganti password." };

  const password = tempPassword();
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true } });
  // A reset usually follows a lost or leaked password: end every session of that account.
  await prisma.session.deleteMany({ where: { userId: user.id } });
  await revokeAllSessions(user.id);
  await writeAuditLog({ userId: admin.id, action: "user.password_reset", targetType: "user", targetId: user.id });
  return { ok: "Password direset.", credentials: { username: user.username, password } };
}

export async function setUserActiveAction(userId: string, active: boolean): Promise<void> {
  const admin = await requireSuperAdmin();
  if (userId === admin.id) return;
  await prisma.user.update({ where: { id: userId }, data: { active } });
  if (!active) await revokeAllSessions(userId);
  await writeAuditLog({ userId: admin.id, action: active ? "user.activate" : "user.deactivate", targetType: "user", targetId: userId });
  revalidatePath("/app", "layout");
}

const CreateOperatorSchema = z.object({
  name: z.string().trim().min(2).max(80),
  username: usernameSchema,
  role: z.enum(["OPERATOR", "SUPER_ADMIN"]),
});

export async function createOperatorAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const admin = await requireSuperAdmin();
  const parsed = CreateOperatorSchema.safeParse({
    name: formData.get("name"),
    username: formData.get("username"),
    role: formData.get("role") ?? "OPERATOR",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (await prisma.user.findUnique({ where: { username: parsed.data.username } })) return { error: "Username sudah dipakai." };

  const password = tempPassword();
  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      username: parsed.data.username,
      platformRole: parsed.data.role,
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
    },
  });
  await writeAuditLog({ userId: admin.id, action: "user.create", targetType: "user", targetId: user.id, meta: { role: parsed.data.role } });
  revalidatePath("/app/admin/operators");
  return { ok: `Akun ${parsed.data.name} dibuat.`, credentials: { username: user.username, password } };
}

export async function setOperatorBrandAction(userId: string, brandId: string, assigned: boolean): Promise<void> {
  const admin = await requireSuperAdmin();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.platformRole !== "OPERATOR") return;
  if (assigned) {
    await prisma.membership.upsert({
      where: { userId_brandId: { userId, brandId } },
      create: { userId, brandId, role: "OPERATOR" },
      update: {},
    });
  } else {
    await prisma.membership.deleteMany({ where: { userId, brandId, role: "OPERATOR" } });
  }
  await writeAuditLog({ userId: admin.id, brandId, action: assigned ? "operator.assign" : "operator.unassign", targetType: "user", targetId: userId });
  revalidatePath("/app", "layout");
}
