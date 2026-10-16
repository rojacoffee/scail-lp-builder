import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { canAccessBrand, requireActiveUser } from "@/lib/auth";
import { brandPageUrl } from "@/lib/hosts";
import { Editor } from "./editor";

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

  return (
    <Editor
      userId={user.id}
      page={{
        id: page.id,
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
    />
  );
}
