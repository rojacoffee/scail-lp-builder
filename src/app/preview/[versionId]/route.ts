import { prisma } from "@/lib/prisma";
import { canAccessBrand, getCurrentUser } from "@/lib/auth";
import { renderPreviewHtml } from "@/lib/site";

// Dashboard-only preview of one published version (used by the heatmap).
// Same-origin framing only; requires a session with access to the brand.
export async function GET(_req: Request, ctx: RouteContext<"/preview/[versionId]">) {
  const { versionId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return new Response("Tidak diizinkan", { status: 401 });
  const version = await prisma.pageVersion.findUnique({ where: { id: versionId }, select: { page: { select: { brandId: true } } } });
  if (!version || !(await canAccessBrand(user, version.page.brandId))) return new Response("Tidak ditemukan", { status: 404 });
  const html = await renderPreviewHtml(versionId);
  if (!html) return new Response("Tidak ditemukan", { status: 404 });
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'; script-src 'none'",
    },
  });
}
