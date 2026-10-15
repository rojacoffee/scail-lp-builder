import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionToken, hashToken, IDLE_TIMEOUT_MS } from "@/lib/session";
import type { PlatformRole } from "@/generated/prisma/client";

const ACTIVITY_REFRESH_MS = 5 * 60 * 1000;

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  platformRole: PlatformRole;
  mustChangePassword: boolean;
  impersonatorId: string | null;
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = await getSessionToken();
  if (!token) return null;

  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          name: true,
          platformRole: true,
          mustChangePassword: true,
          active: true,
        },
      },
    },
  });

  if (!session || session.expiresAt < new Date()) return null;
  if (!session.user.active) return null;

  const idleMs = Date.now() - session.lastActiveAt.getTime();
  if (idleMs > IDLE_TIMEOUT_MS) return null;
  if (idleMs > ACTIVITY_REFRESH_MS) {
    await prisma.session
      .update({ where: { tokenHash }, data: { lastActiveAt: new Date() } })
      .catch(() => {});
  }

  const { id, username, name, platformRole, mustChangePassword } = session.user;
  return { id, username, name, platformRole, mustChangePassword, impersonatorId: session.impersonatorId };
});

export function isScailStaff(user: SessionUser): boolean {
  return user.platformRole === "SUPER_ADMIN" || user.platformRole === "OPERATOR";
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Like requireUser, but also sends users who still hold a temporary password to the change form. */
export async function requireActiveUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.mustChangePassword) redirect("/app/akun/password");
  return user;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
  const user = await requireActiveUser();
  if (user.platformRole !== "SUPER_ADMIN") redirect("/app");
  return user;
}

/** Brands a user can open. Super Admin sees all; everyone else only their memberships. */
export async function listAccessibleBrands(user: SessionUser) {
  return prisma.brand.findMany({
    where:
      user.platformRole === "SUPER_ADMIN"
        ? {}
        : { active: true, memberships: { some: { userId: user.id } } },
    orderBy: { name: "asc" },
  });
}

export async function canAccessBrand(user: SessionUser, brandId: string): Promise<boolean> {
  if (user.platformRole === "SUPER_ADMIN") return true;
  const membership = await prisma.membership.findUnique({
    where: { userId_brandId: { userId: user.id, brandId } },
    select: { brand: { select: { active: true } } },
  });
  return !!membership && membership.brand.active;
}

/** Resolve a brand by slug for the current user, or 404 (never reveal brands the user can't open). */
export async function requireBrandBySlug(slug: string) {
  const user = await requireActiveUser();
  const brand = await prisma.brand.findUnique({ where: { slug } });
  if (!brand || !(await canAccessBrand(user, brand.id))) notFound();
  return { user, brand };
}

/** API variant: returns null instead of redirecting/404ing so route handlers can answer with JSON. */
export async function getUserForBrand(brandId: string): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return null;
  return (await canAccessBrand(user, brandId)) ? user : null;
}
