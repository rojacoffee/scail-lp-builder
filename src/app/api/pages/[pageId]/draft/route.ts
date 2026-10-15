import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { csrfCheck } from "@/lib/csrf";
import { parsePageData } from "@/lib/page-data";
import type { Prisma } from "@/generated/prisma/client";

const Body = z.object({ data: z.unknown(), revision: z.number().int().min(0) });

export async function PUT(req: Request, ctx: RouteContext<"/api/pages/[pageId]/draft">) {
  const csrf = csrfCheck(req);
  if (csrf) return csrf;
  const { pageId } = await ctx.params;

  const page = await prisma.page.findUnique({ where: { id: pageId }, select: { id: true, brandId: true, draftRevision: true, status: true } });
  if (!page) return NextResponse.json({ error: "Halaman tidak ditemukan" }, { status: 404 });
  const user = await getUserForBrand(page.brandId);
  if (!user) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });
  if (page.status === "ARCHIVED") return NextResponse.json({ error: "Halaman sudah diarsipkan" }, { status: 409 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  const parsed = parsePageData(body.data.data);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 422 });

  // Optimistic concurrency: only the holder of the current revision may write.
  const updated = await prisma.page.updateMany({
    where: { id: pageId, draftRevision: body.data.revision },
    data: { draftData: parsed.data as Prisma.InputJsonValue, draftRevision: { increment: 1 }, updatedById: user.id },
  });
  if (updated.count === 0) {
    return NextResponse.json({ error: "Halaman diubah di tab/perangkat lain. Muat ulang editor agar tidak menimpa." }, { status: 409 });
  }
  return NextResponse.json({ revision: body.data.revision + 1, savedAt: new Date().toISOString() });
}
