import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { canAccessBrand, requireActiveUser } from "@/lib/auth";
import { brandPageUrl } from "@/lib/hosts";
import { Editor } from "./editor";
import { pagePixels } from "@/lib/capi";

export const metadata: Metadata = { title: "Editor" };

export default async function EditorPage({ params }: PageProps<"/app/editor/[pageId]">) {
  const user = await requireActiveUser();
  const { pageId } = await params;
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    include: { brand: { include: { tracking: true } }, publishedVersion: { select: { version: true } } },
  });
  if (!page || page.status === "ARCHIVED" || !(await canAccessBrand(user, page.brandId))) notFound();
  const isHome = page.brand.homePageId === page.id;
  const t = page.brand.tracking;
  const trackers =
    pagePixels(t?.metaPixelIds ?? [], page.pixelOverride).length + pagePixels(t?.tiktokPixelIds ?? [], page.pixelOverride).length + (t?.ga4MeasurementId ? 1 : 0) + (t?.clarityProjectId ? 1 : 0);
  const headCodes = await prisma.customCode.findMany({ where: { brandId: page.brandId, active: true, position: "HEAD", OR: [{ pageId: null }, { pageId: page.id }] }, select: { html: true } });
  const headScripts = headCodes.reduce((n, c) => n + (c.html.match(/<script\b/gi)?.length ?? 0), 0);

  return (
    <Editor
      userId={user.id}
      page={{
        id: page.id,
        slug: page.slug,
        title: page.title,
        status: page.status,
        revision: page.draftRevision,
        data: page.draftData as object,
        liveVersion: page.publishedVersion?.version ?? null,
      }}
      brand={{
        id: page.brand.id,
        slug: page.brand.slug,
        name: page.brand.name,
        defaultWa: page.brand.defaultWaNumber,
        hasPixel: (page.brand.tracking?.metaPixelIds.length ?? 0) + (page.brand.tracking?.tiktokPixelIds.length ?? 0) > 0,
      }}
      publicUrl={brandPageUrl(page.brand.slug, isHome ? null : page.slug)}
      speed={{ trackers, headScripts }}
    />
  );
}
