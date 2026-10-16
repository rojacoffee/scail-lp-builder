import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { TrashActions } from "@/components/brand/trash-actions";

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function TrashPage({ params }: PageProps<"/app/b/[brandSlug]/trash">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const pages = await prisma.page.findMany({
    where: { brandId: brand.id, status: "ARCHIVED" },
    orderBy: { trashedAt: "desc" },
    select: { id: true, title: true, slug: true, trashedAt: true, trashedFromSlug: true, _count: { select: { leads: true } } },
  });
  const now = new Date().getTime();
  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Halaman
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-ink">Sampah</h1>
        <p className="text-sm text-muted-foreground">Halaman di sini offline dan otomatis terhapus permanen 30 hari setelah dipindahkan. Lead tetap tersimpan.</p>
      </div>
      {pages.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">Sampah kosong.</div>
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {pages.map((p) => {
            const left = p.trashedAt ? Math.max(0, 30 - Math.floor((now - p.trashedAt.getTime()) / DAY_MS)) : 30;
            return (
              <div key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">{p.title}</div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>/{p.trashedFromSlug ?? p.slug}</span>
                    {p.trashedAt ? (
                      <span>Dipindahkan {p.trashedAt.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" })}</span>
                    ) : null}
                    <span>Terhapus otomatis dalam {left} hari</span>
                    {p._count.leads ? <span>{p._count.leads} lead</span> : null}
                  </div>
                </div>
                <TrashActions pageId={p.id} title={p.title} />
              </div>
            );
          })}
        </div>
      )}
    </PageBody>
  );
}
