import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { csrfCheck } from "@/lib/csrf";
import { publishPage } from "@/lib/pages";
import { brandPageUrl } from "@/lib/hosts";

const Body = z.object({ revision: z.number().int().min(0) });

export async function POST(req: Request, ctx: RouteContext<"/api/pages/[pageId]/publish">) {
  const csrf = csrfCheck(req);
  if (csrf) return csrf;
  const { pageId } = await ctx.params;
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: true } });
  if (!page) return NextResponse.json({ error: "Halaman tidak ditemukan" }, { status: 404 });
  const user = await getUserForBrand(page.brandId);
  if (!user) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

  const result = await publishPage(pageId, user.id, body.data.revision);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  const isHome = page.brand.homePageId === page.id;
  return NextResponse.json({ version: result.version, issues: result.issues, url: brandPageUrl(page.brand.slug, isHome ? null : page.slug) });
}
