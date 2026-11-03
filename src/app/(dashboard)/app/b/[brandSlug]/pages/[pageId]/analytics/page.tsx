import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Flame, Gauge, MousePointerClick, Sparkles, TriangleAlert } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { pageBlocks, pageBy, pageCtas, pageDaily, pageScroll, pageSummary, readAnalyticsFilters } from "@/lib/analytics/queries";
import { orderedBlocks } from "@/blocks/describe";
import type { PageData } from "@/blocks/render";
import { PageBody } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { RangeFilter } from "@/components/analytics/range-filter";
import { BarList, StatTile, num, pct } from "@/components/analytics/parts";
import { TrendChart } from "@/components/analytics/trend-chart";

const DEVICE: Record<string, string> = { m: "HP", t: "Tablet", d: "Desktop", "": "Tidak diketahui" };

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="font-semibold text-ink">{title}</h2>
      {description ? <p className="mb-4 text-sm text-muted-foreground">{description}</p> : <div className="mb-4" />}
      {children}
    </section>
  );
}

export default async function PageAnalytics({ params, searchParams }: PageProps<"/app/b/[brandSlug]/pages/[pageId]/analytics">) {
  const { brandSlug, pageId } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const page = await prisma.page.findFirst({
    where: { id: pageId, brandId: brand.id, status: { not: "ARCHIVED" } },
    include: { versions: { orderBy: { version: "desc" }, select: { id: true, version: true, data: true, publishedAt: true } } },
  });
  if (!page) notFound();
  const f = readAnalyticsFilters(sp);

  const [summary, daily, ctas, blocks, scroll, sources, devices, versions] = await Promise.all([
    pageSummary(page.id, f),
    pageDaily(page.id, f),
    pageCtas(page.id, f),
    pageBlocks(page.id, f),
    pageScroll(page.id, f),
    pageBy(page.id, f, "source"),
    pageBy(page.id, f, "device"),
    pageBy(page.id, { ...f, version: null }, "version"),
  ]);

  // Section funnel follows the selected version's layout (default: newest).
  const layoutVersion = page.versions.find((v) => v.id === f.version) ?? page.versions[0];
  const layout = layoutVersion ? orderedBlocks(layoutVersion.data as unknown as PageData) : [];
  const versionNo = new Map(page.versions.map((v) => [v.id, v.version]));
  const base = `/app/b/${brand.slug}/pages/${page.id}/analytics`;
  const qs = new URLSearchParams({ from: f.from, to: f.to, ...(f.version ? { version: f.version } : {}), ...(f.source ? { source: f.source } : {}), ...(f.device ? { device: f.device } : {}) });
  const problemBlocks = layout.map((b) => ({ ...b, s: blocks.get(b.id) })).filter((b) => (b.s?.rage ?? 0) + (b.s?.dead ?? 0) > 0);

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}/analytics?from=${f.from}&to=${f.to}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Analytics brand
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">{page.title}</h1>
          <p className="text-sm text-muted-foreground">/{page.slug}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/app/b/${brand.slug}/pages/${page.id}/speed`}>
              <Gauge className="size-4" /> Kecepatan
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/app/b/${brand.slug}/pages/${page.id}/optimizer`}>
              <Sparkles className="size-4" /> AI Optimizer
            </Link>
          </Button>
          <Button asChild>
            <Link href={`/app/b/${brand.slug}/pages/${page.id}/heatmap?from=${f.from}&to=${f.to}${f.device ? `&device=${f.device}` : ""}`}>
              <Flame className="size-4" /> Heatmap klik
            </Link>
          </Button>
          <Button asChild variant="outline">
            <a href={`/api/pages/${page.id}/analytics/export?${qs}`}>
              <Download className="size-4" /> Export CSV
            </a>
          </Button>
        </div>
      </div>

      <RangeFilter
        base={base}
        from={f.from}
        to={f.to}
        selects={[
          { name: "source", label: "Sumber", value: f.source ?? "", options: sources.map((s) => ({ value: s.key, label: s.key })) },
          { name: "device", label: "Perangkat", value: f.device ?? "", options: [{ value: "m", label: "HP" }, { value: "t", label: "Tablet" }, { value: "d", label: "Desktop" }] },
          { name: "version", label: "Versi", value: f.version ?? "", options: page.versions.map((v) => ({ value: v.id, label: `v${v.version}` })) },
        ]}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Pengunjung" value={num(summary.visitors)} hint={`${num(summary.sessions)} sesi`} />
        <StatTile label="Page view" value={num(summary.pageviews)} />
        <StatTile label="CTR CTA" value={pct(summary.ctaVisitors, summary.visitors)} hint={`${num(summary.ctaVisitors)} pengunjung klik`} />
        <StatTile label="Lead dari form" value={num(summary.leads)} hint={`Konversi ${pct(summary.leads, summary.visitors)}`} />
        <StatTile label="Klik frustrasi" value={num(summary.rage + summary.dead)} hint={`${num(summary.rage)} rage · ${num(summary.dead)} dead`} />
      </div>

      <Card title="Tren harian">
        <TrendChart data={daily} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Klik per tombol" description="Berapa pengunjung yang mengklik tiap tombol atau gambar yang bisa diklik.">
          <BarList
            rows={ctas.map((c, i) => ({ key: `${c.label}-${i}`, label: c.label, value: c.visitors, display: pct(c.visitors, summary.visitors), note: `${num(c.clicks)} klik` }))}
            max={Math.max(1, ...ctas.map((c) => c.visitors))}
            empty="Belum ada klik CTA di rentang ini."
          />
        </Card>
        <Card title="Scroll depth" description="Persentase pengunjung yang scroll sampai batas tertentu.">
          <BarList
            rows={scroll.map((s) => ({ key: String(s.mark), label: `Sampai ${s.mark}% halaman`, value: s.visitors, display: pct(s.visitors, summary.visitors) }))}
            max={Math.max(1, summary.visitors)}
          />
        </Card>
      </div>

      <Card
        title="Drop-off per section"
        description={`Persentase pengunjung yang melihat tiap bagian (minimal setengahnya terlihat 1 detik). Urutan mengikuti v${layoutVersion?.version ?? "-"}.`}
      >
        <BarList
          rows={layout.map((b) => {
            const s = blocks.get(b.id);
            const frustration = (s?.rage ?? 0) + (s?.dead ?? 0);
            return {
              key: b.id,
              label: b.label,
              value: s?.viewers ?? 0,
              display: pct(s?.viewers ?? 0, summary.visitors),
              note: frustration ? `${frustration} klik frustrasi` : `${num(s?.clicks ?? 0)} klik`,
              indent: b.depth > 0,
            };
          })}
          max={Math.max(1, summary.visitors)}
          empty="Halaman belum punya versi yang dipublish."
        />
      </Card>

      {problemBlocks.length ? (
        <Card title="Klik frustrasi" description="Rage click: diklik berkali-kali cepat. Dead click: diklik tapi bukan tombol atau link, sering terjadi pada banner yang terlihat seperti tombol.">
          <ul className="divide-y text-sm">
            {problemBlocks.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                <span className="flex min-w-0 items-center gap-2">
                  <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
                  <span className="truncate text-ink">{b.label}</span>
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {num(b.s?.rage ?? 0)} rage · {num(b.s?.dead ?? 0)} dead
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <MousePointerClick className="size-3.5" /> Lihat posisinya di Heatmap klik (tombol di atas).
          </p>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {(
          [
            ["Sumber traffic (utm_source)", sources, (k: string) => k],
            ["Perangkat", devices, (k: string) => DEVICE[k] ?? k],
            ["Versi halaman", versions, (k: string) => (versionNo.get(k) ? `v${versionNo.get(k)}` : "Tidak diketahui")],
          ] as const
        ).map(([title, rows, name]) => (
          <Card key={title} title={title}>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada data.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium"></th>
                    <th className="pb-2 text-right font-medium">Pengunjung</th>
                    <th className="pb-2 text-right font-medium">CTR</th>
                    <th className="pb-2 text-right font-medium">Lead</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.key}>
                      <td className="max-w-32 truncate py-1.5 text-ink">{name(r.key)}</td>
                      <td className="py-1.5 text-right tabular-nums">{num(r.visitors)}</td>
                      <td className="py-1.5 text-right tabular-nums">{pct(r.ctaVisitors, r.visitors)}</td>
                      <td className="py-1.5 text-right tabular-nums">{num(r.leads)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        ))}
      </div>
    </PageBody>
  );
}
