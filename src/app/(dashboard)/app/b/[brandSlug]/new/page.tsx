import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { brandPageUrl } from "@/lib/hosts";
import { PageBody } from "@/components/page-header";
import { NewPageWizard } from "@/components/brand/new-page-form";

export default async function NewPage({ params }: PageProps<"/app/b/[brandSlug]/new">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const [templates, tracking, domain] = await Promise.all([
    prisma.template.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.trackingConfig.findUnique({ where: { brandId: brand.id } }),
    prisma.domain.findFirst({ where: { brandId: brand.id, status: "ACTIVE" }, select: { hostname: true } }),
  ]);
  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">Halaman baru</h1>
        <p className="text-sm text-muted-foreground">Tiga langkah singkat, lalu langsung masuk editor.</p>
      </div>
      <NewPageWizard
        brandId={brand.id}
        baseUrl={domain ? `https://${domain.hostname}/` : brandPageUrl(brand.slug, null)}
        defaultWa={brand.defaultWaNumber}
        pixels={{ meta: tracking?.metaPixelIds.length ?? 0, tiktok: tracking?.tiktokPixelIds.length ?? 0, ga4: !!tracking?.ga4MeasurementId }}
        trackingUrl={`/app/b/${brand.slug}/tracking`}
        templates={templates.map((t) => ({ id: t.id, name: t.name, description: t.description ?? "", objective: t.objective }))}
      />
    </PageBody>
  );
}
