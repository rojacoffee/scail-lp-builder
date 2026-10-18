import Link from "next/link";
import { ExternalLink, FilePenLine, Home, Plus, Trash2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { brandPageUrl } from "@/lib/hosts";
import { PageBody } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageRowMenu } from "@/components/brand/page-row-menu";
import { PageCollection } from "@/components/brand/page-collection";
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
      <div className="collection-heading">
        <div>
          <h1 className="page-title">Halaman</h1>
          <p className="mt-3 text-sm text-muted-foreground">Dari draft sampai live. Semua halaman {brand.name} ada di sini.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
        <PageCollection items={pages.map((p) => {
            const isHome = brand.homePageId === p.id;
            const url = brandPageUrl(brand.slug, isHome ? null : p.slug);
            const status = STATUS[p.status] ?? STATUS.DRAFT;
            // Content comparison, not timestamps: publishing itself touches updatedAt.
            const pending = !!p.publishedVersion && JSON.stringify(p.draftData) !== JSON.stringify(p.publishedVersion.data);
            const stats = [
              { value: visitors.get(p.id) ?? 0, label: "pengunjung", hint: "Total pengunjung unik sejak halaman pertama kali dikunjungi" },
              { value: views.get(p.id) ?? 0, label: "page view", hint: "Total halaman dibuka, termasuk kunjungan ulang" },
            ];
            return { id: p.id, title: p.title, slug: p.slug, status: p.status, content: (
              <article className="page-card">
                <Link href={`/app/editor/${p.id}`} className="page-preview" aria-label={`Edit ${p.title}`}>
                  {p.publishedVersion ? <>
                    <div className="page-preview-viewport" aria-hidden="true"><iframe src={`/preview/${p.publishedVersionId}`} title={`Preview versi tersimpan ${p.title}`} loading="lazy" tabIndex={-1} sandbox="" /></div>
                    <span className="page-preview-caption">{p.status === "PUBLISHED" ? "Versi live" : "Versi terakhir"} · v{p.publishedVersion.version}</span>
                  </> : <div className="page-draft-preview"><FilePenLine size={28} strokeWidth={1.4} aria-hidden="true" /><span>Masih dalam proses</span><small>Draft belum dipublish</small></div>}
                  <span className="page-preview-edit">Buka editor</span>
                </Link>
                <div className="page-card-content">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={status.variant}>{status.label}</Badge>
                    {isHome ? (
                      <Badge variant="outline" className="gap-1"><Home className="size-3" /> Halaman utama</Badge>
                    ) : null}
                    {pending ? <Badge variant="outline" className="h-auto max-w-full border-warning whitespace-normal text-ink">Perubahan belum live</Badge> : null}
                  </div>
                  <h2 className="page-card-title"><Link href={`/app/editor/${p.id}`} className="hover:underline">{p.title}</Link></h2>
                  <div className="page-card-url">
                    {p.status === "PUBLISHED" ? (
                      <a href={url} target="_blank" rel="noopener" className="inline-flex min-w-0 items-center gap-1 break-all hover:text-foreground">
                        {url.replace(/^https?:\/\//, "")} <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span className="break-all">{url.replace(/^https?:\/\//, "")}</span>
                    )}
                  </div>
                  <p className="page-card-date" title={`Dibuat ${p.createdAt.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" })}`}>Diubah {p.updatedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</p>
                </div>
                <div className="page-card-footer">
                <Link
                  href={`/app/b/${brand.slug}/pages/${p.id}/analytics`}
                  className="page-stats rounded-lg hover:bg-muted"
                >
                  {stats.map((st) => (
                    <div key={st.label} title={st.hint}>
                      <div className="text-lg font-semibold text-ink tabular-nums">{st.value.toLocaleString("id-ID")}</div>
                      <div className="whitespace-nowrap text-xs text-muted-foreground">{st.label}</div>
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
              </article>
            ) };
          })} />
      )}
    </PageBody>
  );
}
