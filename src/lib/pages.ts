import "server-only";
import { prisma } from "@/lib/prisma";
import { invalidateBrandCache } from "@/lib/site";
import { writeAuditLog } from "@/lib/audit";
import { trackingIssues, type TrackingIssue } from "@/lib/page-data";
import type { PageData } from "@/blocks/render";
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
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    include: { brand: { include: { tracking: true } } },
  });
  if (!page) return { ok: false, status: 404, error: "Halaman tidak ditemukan" };
  if (page.draftRevision !== expectedRevision) {
    return { ok: false, status: 409, error: "Ada perubahan lebih baru dari tab/perangkat lain. Muat ulang editor." };
  }

  const data = page.draftData as unknown as PageData;
  const root = (data.root?.props ?? {}) as { title?: string; description?: string };
  const brandHasPixel = (page.brand.tracking?.metaPixelIds.length ?? 0) + (page.brand.tracking?.tiktokPixelIds.length ?? 0) > 0;
  const issues = trackingIssues(data, brandHasPixel);

  const version = await prisma.$transaction(async (tx) => {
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
    return next;
  });

  invalidateBrandCache(page.brand.slug);
  await writeAuditLog({ userId, brandId: page.brandId, action: "page.publish", targetType: "page", targetId: pageId, meta: { version, issues: issues.length } });
  return { ok: true, version, issues };
}
