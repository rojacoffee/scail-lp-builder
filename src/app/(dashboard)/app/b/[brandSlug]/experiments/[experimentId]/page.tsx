import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trophy } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { allocate, experimentStats, MIN_VISITORS_PER_VARIANT } from "@/lib/experiments";
import { goalLabel } from "@/lib/experiment-goals";
import { brandPageUrl } from "@/lib/hosts";
import { PageBody } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { ExperimentControls } from "@/components/experiments/experiment-controls";
import { pct, num } from "@/components/analytics/parts";

export default async function ExperimentPage({ params }: PageProps<"/app/b/[brandSlug]/experiments/[experimentId]">) {
  const { brandSlug, experimentId } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const exp = await prisma.experiment.findFirst({
    where: { id: experimentId, brandId: brand.id },
    include: { control: true, variants: { orderBy: { label: "asc" }, include: { page: { select: { id: true, title: true, slug: true, status: true } } } } },
  });
  if (!exp) notFound();

  const started = exp.startedAt;
  const stats = started ? await experimentStats({ id: exp.id, goal: exp.goal, startedAt: started, stoppedAt: exp.stoppedAt, variants: exp.variants }) : [];
  const { allocation, pBest, warmingUp } = allocate(exp.mode, exp.variants, stats);
  const control = stats.find((s) => s.pageId === exp.controlPageId);
  const rate = (s?: { visitors: number; conversions: number }) => (s && s.visitors ? s.conversions / s.visitors : 0);
  const best = [...exp.variants].sort((a, b) => (pBest[b.id] ?? 0) - (pBest[a.id] ?? 0))[0];
  const enoughData = stats.length > 0 && stats.every((s) => s.visitors >= MIN_VISITORS_PER_VARIANT);
  const confident = enoughData && (pBest[best?.id] ?? 0) >= 0.95;
  const entryUrl = brandPageUrl(brand.slug, brand.homePageId === exp.controlPageId ? null : exp.control.slug);
  const statusLabel = { DRAFT: "Draft", RUNNING: "Berjalan", STOPPED: "Selesai" }[exp.status];

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}/experiments`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Semua A/B test
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-ink">{exp.name}</h1>
            <Badge variant={exp.status === "RUNNING" ? "default" : "secondary"}>{statusLabel}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Goal: {goalLabel(exp.goal)} · {exp.mode === "SMART" ? "Smart Split" : "Bobot tetap"}
            {started ? ` · mulai ${started.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}` : ""}
          </p>
        </div>
        <ExperimentControls
          id={exp.id}
          status={exp.status}
          mode={exp.mode}
          variants={exp.variants.map((v) => ({ id: v.id, label: v.label, weight: v.weight, live: v.page.status === "PUBLISHED" }))}
          bestVariantId={confident ? best.id : null}
        />
      </div>

      {/* Page Flow: entry URL → traffic split → variant pages → goal. */}
      <section className="rounded-xl border bg-card p-5" aria-label="Alur halaman">
        <h2 className="mb-4 font-semibold text-ink">Alur pengunjung</h2>
        <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,0.9fr)]">
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="text-xs text-muted-foreground">Link iklan</div>
            <div className="font-mono break-all text-ink">{entryUrl.replace(/^https?:\/\//, "")}</div>
          </div>
          <ul className="space-y-2">
            {exp.variants.map((v) => {
              const s = stats.find((x) => x.variantId === v.id);
              return (
                <li key={v.id} className="flex items-center gap-3">
                  <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums" title="Porsi traffic saat ini">
                    {exp.status === "RUNNING" ? pct(allocation[v.id] ?? 0, 1) : "–"}
                  </span>
                  <span aria-hidden="true" className="h-px w-6 shrink-0 bg-border" />
                  <div className={`min-w-0 flex-1 rounded-lg border p-2.5 text-sm ${exp.winnerPageId === v.pageId ? "border-success" : ""}`}>
                    <div className="flex items-center gap-2">
                      <span className="grid size-6 shrink-0 place-items-center rounded bg-primary text-xs font-semibold text-primary-foreground">{v.label}</span>
                      <Link href={`/app/editor/${v.page.id}`} className="truncate font-medium text-ink hover:underline">
                        {v.page.title}
                      </Link>
                      {exp.winnerPageId === v.pageId ? <Trophy className="size-4 text-success" aria-label="Pemenang" /> : null}
                    </div>
                    <div className="mt-0.5 break-words text-xs text-muted-foreground">
                      /{v.page.slug} · {s ? `${num(s.visitors)} pengunjung · konversi ${pct(s.conversions, s.visitors)}` : "belum ada data"}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="text-xs text-muted-foreground">Goal</div>
            <div className="text-ink">{goalLabel(exp.goal)}</div>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="p-5 pb-3">
          <h2 className="font-semibold text-ink">Hasil</h2>
          <p className="text-sm text-muted-foreground">
            {!started
              ? "Test belum dimulai."
              : !enoughData
                ? `Kumpulkan minimal ${MIN_VISITORS_PER_VARIANT} pengunjung per varian sebelum menyimpulkan.${warmingUp && exp.mode === "SMART" ? " Selama itu traffic dibagi rata." : ""}`
                : confident
                  ? `Varian ${best.label} kemungkinan besar terbaik (${pct(pBest[best.id], 1)}).`
                  : "Belum ada pemenang yang meyakinkan (belum ada varian dengan peluang terbaik di atas 95%)."}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Varian</th>
                <th className="px-4 py-2 text-right font-medium">Pengunjung</th>
                <th className="px-4 py-2 text-right font-medium">Konversi</th>
                <th className="px-4 py-2 text-right font-medium">Rate</th>
                <th className="px-4 py-2 text-right font-medium">vs A</th>
                <th className="px-4 py-2 text-right font-medium">Peluang terbaik</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {exp.variants.map((v) => {
                const s = stats.find((x) => x.variantId === v.id);
                const uplift = control && rate(control) > 0 && v.pageId !== exp.controlPageId ? (rate(s) - rate(control)) / rate(control) : null;
                return (
                  <tr key={v.id}>
                    <td className="px-4 py-2.5 font-medium text-ink">
                      {v.label} · {v.page.title}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{num(s?.visitors ?? 0)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{num(s?.conversions ?? 0)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{pct(s?.conversions ?? 0, s?.visitors ?? 0)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {uplift == null ? "–" : `${uplift >= 0 ? "+" : ""}${(uplift * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{started && stats.some((x) => x.visitors > 0) ? pct(pBest[v.id] ?? 0, 1) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </PageBody>
  );
}
