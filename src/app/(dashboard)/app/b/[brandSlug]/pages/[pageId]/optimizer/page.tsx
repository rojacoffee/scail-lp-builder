import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import type { OptimizerResult } from "@/lib/ai/optimizer";
import { PageBody } from "@/components/page-header";
import { RunOptimizer, ReviewView } from "@/components/optimizer/optimizer-view";

export default async function OptimizerPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/pages/[pageId]/optimizer">) {
  const { brandSlug, pageId } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const page = await prisma.page.findFirst({ where: { id: pageId, brandId: brand.id, status: { not: "ARCHIVED" } } });
  if (!page) notFound();
  const reviews = await prisma.aiReview.findMany({ where: { pageId: page.id }, orderBy: { createdAt: "desc" }, take: 20 });
  const selected = reviews.find((r) => r.id === sp.review) ?? reviews[0];
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}/pages/${page.id}/analytics`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Analytics halaman
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-ink">
            <Sparkles className="size-5 text-brand" /> AI Optimizer: {page.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            AI membaca struktur halaman, data pengunjung asli, dan strategi brand, lalu memberi skor dan saran. Perubahan tidak pernah langsung live.
          </p>
        </div>
        <RunOptimizer pageId={page.id} />
      </div>
      {!brand.playbook ? (
        <p className="rounded-md bg-warning/15 px-3 py-2 text-sm text-ink">
          Strategi brand belum diisi, jadi AI menilai dengan asumsi umum.{" "}
          <Link href={`/app/b/${brand.slug}/settings`} className="underline">
            Isi di Pengaturan
          </Link>{" "}
          (mis. tujuan iklan, event utama, gaya halaman).
        </p>
      ) : null}

      {selected ? (
        <ReviewView
          review={{
            id: selected.id,
            status: selected.status,
            error: selected.error,
            model: selected.model,
            range: `${selected.rangeFrom} s/d ${selected.rangeTo}`,
            createdAt: fmt(selected.createdAt),
            visitors: Number((selected.input as { totals?: { visitors?: number } })?.totals?.visitors ?? 0),
            output: (selected.output as unknown as OptimizerResult) ?? null,
            appliedIds: selected.appliedIds,
          }}
          editorHref={`/app/editor/${page.id}`}
        />
      ) : (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">Belum ada analisa. Klik &quot;Analisa sekarang&quot;.</div>
      )}

      {reviews.length > 1 ? (
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold text-ink">Riwayat analisa</h2>
          <ul className="divide-y text-sm">
            {reviews.map((r) => {
              const out = r.output as unknown as OptimizerResult | null;
              return (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`?review=${r.id}`} className={r.id === selected?.id ? "font-medium text-ink" : "text-ink hover:underline"}>
                    {fmt(r.createdAt)}
                  </Link>
                  <span className="text-muted-foreground tabular-nums">{r.status === "DONE" && out ? `skor ${out.score}` : "gagal"}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </PageBody>
  );
}
