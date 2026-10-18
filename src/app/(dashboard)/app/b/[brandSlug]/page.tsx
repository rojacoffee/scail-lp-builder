import Link from "next/link";
import { ExternalLink, Home, Plus, Trash2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { brandPageUrl } from "@/lib/hosts";
import { PageBody } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageRowMenu } from "@/components/brand/page-row-menu";
import { lifetimePageViews, lifetimeVisitors } from "@/lib/analytics/store";

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  DRAFT: { label: "Draft", variant: "outline" },
  PUBLISHED: { label: "Live", variant: "default" },
  UNPUBLISHED: { label: "Diturunkan", variant: "secondary" },
};

export default async function BrandPagesPage({ params }: PageProps<"/app/b/[brandSlug]">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  // Newest first by creation date: a stable order that does not jump around on edits.
  const pages = await prisma.page.findMany({
    where: { brandId: brand.id, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
    include: { publishedVersion: { select: { version: true, publishedAt: true, data: true } } },
  });
  const [visitors, views, trashCount] = await Promise.all([
    lifetimeVisitors(pages.map((p) => p.id)),
    lifetimePageViews(pages.map((p) => p.id)),
    prisma.page.count({ where: { brandId: brand.id, status: "ARCHIVED" } }),
  ]);

  return (
    <PageBody>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Halaman</h1>
          <p className="text-sm text-muted-foreground">Landing page milik {brand.name}.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href={`/app/b/${brand.slug}/trash`}>
              <Trash2 className="size-4" /> Sampah{trashCount ? ` (${trashCount})` : ""}
            </Link>
          </Button>
          <Button asChild>
            <Link href={`/app/b/${brand.slug}/new`}>
              <Plus className="size-4" /> Halaman baru
            </Link>
          </Button>
        </div>
      </div>

      {pages.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center">
          <p className="font-medium text-ink">Belum ada halaman</p>
          <p className="mt-1 text-sm text-muted-foreground">Mulai dari template Bio IG, Katalog Produk, atau Sales Page.</p>
          <Button asChild className="mt-4">
            <Link href={`/app/b/${brand.slug}/new`}>Buat halaman pertama</Link>
          </Button>
        </div>
      ) : (
        <div className="page-list">
          <div className="page-list-label"><span>Halaman & status publikasi</span><span>Performa sejak pertama dikunjungi</span></div>
          {pages.map((p) => {
            const isHome = brand.homePageId === p.id;
            const url = brandPageUrl(brand.slug, isHome ? null : p.slug);
            const status = STATUS[p.status] ?? STATUS.DRAFT;
            // Content comparison, not timestamps: publishing itself touches updatedAt.
            const pending = !!p.publishedVersion && JSON.stringify(p.draftData) !== JSON.stringify(p.publishedVersion.data);
            const stats = [
              { value: visitors.get(p.id) ?? 0, label: "pengunjung", hint: "Total pengunjung unik sejak halaman pertama kali dikunjungi" },
              { value: views.get(p.id) ?? 0, label: "page view", hint: "Total halaman dibuka, termasuk kunjungan ulang" },
            ];
            return (
              <div key={p.id} className="page-list-row">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/app/editor/${p.id}`} className="truncate font-medium text-ink hover:underline">{p.title}</Link>
                    <Badge variant={status.variant}>{status.label}</Badge>
                    {isHome ? (
                      <Badge variant="outline" className="gap-1"><Home className="size-3" /> Halaman utama</Badge>
                    ) : null}
                    {pending ? <Badge variant="outline" className="border-warning text-ink">Ada perubahan belum dipublish</Badge> : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {p.status === "PUBLISHED" ? (
                      <a href={url} target="_blank" rel="noopener" className="inline-flex min-w-0 items-center gap-1 break-all hover:text-foreground">
                        {url.replace(/^https?:\/\//, "")} <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span className="break-all">{url.replace(/^https?:\/\//, "")}</span>
                    )}
                    <span>Dibuat {p.createdAt.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" })}</span>
                    <span>Diubah {p.updatedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</span>
                    {p.publishedVersion ? <span>Versi live v{p.publishedVersion.version}</span> : null}
                  </div>
                </div>
                <Link
                  href={`/app/b/${brand.slug}/pages/${p.id}/analytics`}
                  className="page-stats shrink-0 rounded-lg p-2 hover:bg-muted"
                >
                  {stats.map((st) => (
                    <div key={st.label} title={st.hint}>
                      <div className="text-lg font-semibold text-ink tabular-nums">{st.value.toLocaleString("id-ID")}</div>
                      <div className="whitespace-nowrap text-xs text-muted-foreground">total {st.label}</div>
                    </div>
                  ))}
                </Link>
                <div className="flex items-center gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/app/editor/${p.id}`}>Edit</Link>
                  </Button>
                  <PageRowMenu
                    page={{ id: p.id, title: p.title, slug: p.slug, noindex: p.noindex, status: p.status, hasVersion: !!p.publishedVersion }}
                    isHome={isHome}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageBody>
  );
}
