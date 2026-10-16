import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { NewExperimentForm } from "@/components/experiments/new-experiment-form";
import { goalLabel, goalOptions } from "@/lib/experiment-goals";
import type { PageData } from "@/blocks/render";

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  DRAFT: { label: "Draft", variant: "outline" },
  RUNNING: { label: "Berjalan", variant: "default" },
  STOPPED: { label: "Selesai", variant: "secondary" },
};

export default async function ExperimentsPage({ params }: PageProps<"/app/b/[brandSlug]/experiments">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const [experiments, pages] = await Promise.all([
    prisma.experiment.findMany({
      where: { brandId: brand.id },
      orderBy: { createdAt: "desc" },
      include: { control: { select: { title: true, slug: true } }, variants: { select: { label: true } } },
    }),
    prisma.page.findMany({
      where: { brandId: brand.id, status: { not: "ARCHIVED" } },
      orderBy: { title: "asc" },
      select: { id: true, title: true, slug: true, status: true, publishedVersion: { select: { data: true } } },
    }),
  ]);
  const goalsByPage = Object.fromEntries(pages.map((p) => [p.id, goalOptions((p.publishedVersion?.data as unknown as PageData) ?? null)]));

  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">A/B test</h1>
        <p className="text-sm text-muted-foreground">
          Uji beberapa versi halaman di satu link iklan yang sama. Pengunjung dibagi otomatis dan selalu melihat versi yang sama saat kembali.
        </p>
      </div>
      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="mb-1 font-semibold text-ink">Test baru</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Siapkan varian dulu: duplikat halaman A dari menu ⋯ di tab Halaman, ubah yang mau diuji (mis. banner atau teks tombol), lalu publish.
        </p>
        <NewExperimentForm brandId={brand.id} pages={pages.map((p) => ({ id: p.id, title: p.title, slug: p.slug, live: p.status === "PUBLISHED" }))} goalsByPage={goalsByPage} />
      </section>
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        {experiments.map((e) => (
          <Link key={e.id} href={`/app/b/${brand.slug}/experiments/${e.id}`} className="flex flex-wrap items-center gap-3 p-4 hover:bg-muted/40">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium text-ink">{e.name}</span>
                <Badge variant={STATUS[e.status].variant}>{STATUS[e.status].label}</Badge>
              </div>
              <div className="text-xs text-muted-foreground">
                /{e.control.slug} · {e.variants.map((v) => v.label).join(" vs ")} · {goalLabel(e.goal)} · {e.mode === "SMART" ? "Smart Split" : "Bobot tetap"}
              </div>
            </div>
          </Link>
        ))}
        {experiments.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Belum ada A/B test.</p> : null}
      </div>
    </PageBody>
  );
}
