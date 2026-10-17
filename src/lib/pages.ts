import "server-only";
import { prisma } from "@/lib/prisma";
import { invalidateBrandCache } from "@/lib/site";
import { writeAuditLog } from "@/lib/audit";
import { parsePageData, trackingIssues, type TrackingIssue } from "@/lib/page-data";
import type { Prisma } from "@/generated/prisma/client";

export const PAGE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const RESERVED_PAGE_SLUGS = new Set(["api", "app", "login", "lpb", "lpb-media", "lpb-lead", "lpb-e", "site-render", "robots-txt", "sitemap-xml", "_next"]);

export function validatePageSlug(slug: string): string | null {
  if (!PAGE_SLUG_RE.test(slug)) return "Slug hanya huruf kecil, angka, dan minus (maks 80).";
  if (RESERVED_PAGE_SLUGS.has(slug)) return "Slug ini dipakai sistem.";
  return null;
}

/**
 * A free slug in the brand based on `base` plus a suffix. The base is shortened
 * first so the suffix always fits; gives up after 50 tries.
 */
export async function freeSlug(brandId: string, base: string, suffix: string): Promise<string | null> {
  const stem = base.slice(0, 60).replace(/-+$/, "");
  for (let i = 1; i <= 50; i++) {
    const slug = `${stem}-${suffix}${i > 1 ? `-${i}` : ""}`;
    if (validatePageSlug(slug)) return null;
    if (!(await prisma.page.findUnique({ where: { brandId_slug: { brandId, slug } } }))) return slug;
  }
  return null;
}

/** Pages a brand may keep outside the trash. */
export const MAX_PAGES_PER_BRAND = 200;

export async function brandHasRoomForPage(brandId: string): Promise<boolean> {
  return (await prisma.page.count({ where: { brandId, status: { not: "ARCHIVED" } } })) < MAX_PAGES_PER_BRAND;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export type PublishResult =
  | { ok: true; version: number; issues: TrackingIssue[] }
  | { ok: false; status: number; error: string };

export async function publishPage(pageId: string, userId: string, expectedRevision: number): Promise<PublishResult> {
  const brand = await prisma.page.findUnique({ where: { id: pageId }, select: { brandId: true, brand: { include: { tracking: true } } } });
  if (!brand) return { ok: false, status: 404, error: "Halaman tidak ditemukan" };
  const brandHasPixel = (brand.brand.tracking?.metaPixelIds.length ?? 0) + (brand.brand.tracking?.tiktokPixelIds.length ?? 0) > 0;

  // Revision check, snapshot and version number all happen under a row lock, so a
  // save landing mid-publish or a second publish cannot slip in between.
  const out = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Page" WHERE id = ${pageId} FOR UPDATE`;
    const page = await tx.page.findUnique({ where: { id: pageId } });
    if (!page) return { ok: false as const, status: 404, error: "Halaman tidak ditemukan" };
    if (page.status === "ARCHIVED") return { ok: false as const, status: 409, error: "Halaman ada di Sampah. Pulihkan dulu sebelum publish." };
    if (page.draftRevision !== expectedRevision) {
      return { ok: false as const, status: 409, error: "Ada perubahan lebih baru dari tab/perangkat lain. Muat ulang editor." };
    }
    const parsed = parsePageData(page.draftData);
    if (!parsed.ok) return { ok: false as const, status: 422, error: parsed.error };
    // Everything that inspects the content runs before anything is written.
    const issues = trackingIssues(parsed.data, brandHasPixel);
    const root = (parsed.data.root?.props ?? {}) as { title?: string; description?: string };
    const last = await tx.pageVersion.findFirst({ where: { pageId }, orderBy: { version: "desc" }, select: { version: true } });
    const next = (last?.version ?? 0) + 1;
    const v = await tx.pageVersion.create({
      data: {
        pageId,
        version: next,
        data: page.draftData as Prisma.InputJsonValue,
        meta: { title: root.title || page.title, description: root.description ?? "" },
        publishedById: userId,
      },
    });
    await tx.page.update({ where: { id: pageId }, data: { publishedVersionId: v.id, status: "PUBLISHED" } });
    return { ok: true as const, version: next, issues };
  });
  if (!out.ok) return out;

  const { issues } = out;
  invalidateBrandCache(brand.brand.slug);
  await writeAuditLog({ userId, brandId: brand.brandId, action: "page.publish", targetType: "page", targetId: pageId, meta: { version: out.version, issues: issues.length } });
  return { ok: true, version: out.version, issues };
}
