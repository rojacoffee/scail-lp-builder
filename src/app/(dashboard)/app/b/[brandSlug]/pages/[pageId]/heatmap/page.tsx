import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { pageClicks, readAnalyticsFilters } from "@/lib/analytics/queries";
import { PageBody } from "@/components/page-header";
import { RangeFilter } from "@/components/analytics/range-filter";
import { HeatmapView } from "@/components/analytics/heatmap-view";

const WIDTH = { m: 390, t: 768, d: 1280 } as const;

export default async function HeatmapPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/pages/[pageId]/heatmap">) {
  const { brandSlug, pageId } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const page = await prisma.page.findFirst({
    where: { id: pageId, brandId: brand.id, status: { not: "ARCHIVED" } },
    include: { versions: { orderBy: { version: "desc" }, select: { id: true, version: true } } },
  });
  if (!page) notFound();
  const f = readAnalyticsFilters(sp, 30);
  const device = f.device ?? "m";
  // A heatmap only makes sense for one layout: default to the newest version.
  const version = page.versions.find((v) => v.id === f.version) ?? page.versions[0];
  const base = `/app/b/${brand.slug}/pages/${page.id}/heatmap`;

  if (!version) {
    return (
      <PageBody>
        <p className="text-sm text-muted-foreground">Halaman ini belum pernah dipublish, jadi belum ada heatmap.</p>
      </PageBody>
    );
  }
  const points = await pageClicks(page.id, { ...f, version: version.id }, device);

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}/pages/${page.id}/analytics?from=${f.from}&to=${f.to}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Analytics halaman
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-ink">Heatmap klik: {page.title}</h1>
        <p className="text-sm text-muted-foreground">
          Warna menunjukkan seberapa sering area diklik pengunjung {device === "m" ? "HP" : device === "t" ? "tablet" : "desktop"} di versi v{version.version}. Preview
          ini tidak dihitung sebagai kunjungan.
        </p>
      </div>
      <RangeFilter
        base={base}
        from={f.from}
        to={f.to}
        selects={[
          { name: "device", label: "Perangkat", value: device, options: [{ value: "m", label: "HP" }, { value: "t", label: "Tablet" }, { value: "d", label: "Desktop" }] },
          { name: "version", label: "Versi", value: version.id, options: page.versions.map((v) => ({ value: v.id, label: `v${v.version}` })) },
        ]}
      />
      <HeatmapView key={`${version.id}-${device}`} previewUrl={`/preview/${version.id}`} width={WIDTH[device]} points={points} />
    </PageBody>
  );
}
