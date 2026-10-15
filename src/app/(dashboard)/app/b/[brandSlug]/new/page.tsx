import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { NewPageForm } from "@/components/brand/new-page-form";

export default async function NewPage({ params }: PageProps<"/app/b/[brandSlug]/new">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const templates = await prisma.template.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">Halaman baru</h1>
        <p className="text-sm text-muted-foreground">Pilih titik awal, lalu isi nama dan link halaman.</p>
      </div>
      <NewPageForm
        brandId={brand.id}
        brandSlug={brand.slug}
        templates={templates.map((t) => ({ id: t.id, name: t.name, description: t.description ?? "", objective: t.objective }))}
      />
    </PageBody>
  );
}
