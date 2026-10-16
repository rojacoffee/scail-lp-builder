import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { brandPageUrl } from "@/lib/hosts";
import { clickInventory } from "@/lib/page-data";
import type { PageData } from "@/blocks/render";
import { PageBody } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PagePixels, UtmBuilder } from "@/components/brand/page-tracking";

export default async function PageTrackingPage({ params }: PageProps<"/app/b/[brandSlug]/pages/[pageId]">) {
  const { brandSlug, pageId } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const page = await prisma.page.findFirst({
    where: { id: pageId, brandId: brand.id, status: { not: "ARCHIVED" } },
    include: { publishedVersion: true },
  });
  if (!page) notFound();
  const [tracking, domains] = await Promise.all([
    prisma.trackingConfig.findUnique({ where: { brandId: brand.id } }),
    prisma.domain.findMany({ where: { brandId: brand.id, status: "ACTIVE" }, select: { hostname: true, homePageId: true } }),
  ]);

  const metaIds = tracking?.metaPixelIds ?? [];
  const tiktokIds = tracking?.tiktokPixelIds ?? [];
  const hasPixel = metaIds.length + tiktokIds.length > 0;
  const live = page.status === "PUBLISHED" && page.publishedVersion;
  const data = (live ? page.publishedVersion!.data : page.draftData) as unknown as PageData;
  const rows = clickInventory(data, hasPixel, brand.defaultWaNumber);
  const pendingChanges = !!page.publishedVersion && page.updatedAt > page.publishedVersion.publishedAt;
  const isHome = brand.homePageId === page.id;

  const bases = [
    { label: `${brand.slug}.scail.id`, url: brandPageUrl(brand.slug, isHome ? null : page.slug) },
    ...domains.map((d) => ({ label: d.hostname, url: `https://${d.hostname}/${d.homePageId === page.id ? "" : page.slug}` })),
  ];

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Semua halaman
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Tracking &amp; link iklan: {page.title}</h1>
          <p className="text-sm text-muted-foreground">
            {live ? `Menampilkan versi live v${page.publishedVersion!.version}.` : "Halaman belum live, menampilkan draft."}
            {pendingChanges ? " Draft punya perubahan yang belum dipublish." : ""}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/app/editor/${page.id}`}>Buka editor</Link>
        </Button>
      </div>

      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Pixel di halaman ini</h2>
        {hasPixel ? (
          <PagePixels pageId={page.id} meta={metaIds} tiktok={tiktokIds} override={page.pixelOverride} />
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Brand ini belum punya Pixel. <Link href={`/app/b/${brand.slug}/tracking`} className="underline">Isi di Pixel &amp; kode</Link>.
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
          <h2 className="font-semibold text-ink">Tombol, gambar, dan form yang bisa diklik</h2>
          <Badge variant={rows.some((r) => r.problems.length) ? "outline" : "secondary"}>
            {rows.filter((r) => r.problems.length).length ? `${rows.filter((r) => r.problems.length).length} perlu dicek` : "Semua siap"}
          </Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Elemen</th>
                <th className="px-4 py-2 font-medium">Tujuan</th>
                <th className="px-4 py-2 font-medium">Meta</th>
                <th className="px-4 py-2 font-medium">TikTok</th>
                <th className="px-4 py-2 font-medium">GA4</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r, i) => (
                <tr key={i} className="align-top">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-ink">{r.label}</div>
                    <div className="text-xs text-muted-foreground">{r.blockType}</div>
                  </td>
                  <td className="max-w-64 px-4 py-2.5 text-xs break-all text-muted-foreground">
                    {r.destination ?? "–"}
                    {r.openInApp ? <div className="mt-1 text-[11px]">buka di app</div> : null}
                    {r.forwardUtm ? <div className="text-[11px]">UTM diteruskan</div> : null}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.meta ?? "–"}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.tiktok ?? "–"}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.ga4 ?? "–"}</td>
                  <td className="px-4 py-2.5">
                    {r.problems.length ? (
                      <span className="inline-flex items-start gap-1 text-xs text-ink">
                        <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
                        {r.problems.join(", ")}
                      </span>
                    ) : (
                      <CircleCheck className="size-4 text-success" aria-label="Siap" />
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Belum ada elemen yang bisa diklik.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section id="link-iklan" className="scroll-mt-4 rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Buat link iklan (UTM)</h2>
        <p className="mb-4 text-sm text-muted-foreground">Tempel hasilnya di kolom Website URL iklan. UTM ikut diteruskan ke link Shopee/Tokopedia dan tercatat di lead.</p>
        <UtmBuilder bases={bases} pageSlug={page.slug} />
      </section>
    </PageBody>
  );
}
