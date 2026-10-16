import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { brandOverview, readAnalyticsFilters } from "@/lib/analytics/queries";
import { PageBody } from "@/components/page-header";
import { RangeFilter } from "@/components/analytics/range-filter";
import { StatTile, num, pct } from "@/components/analytics/parts";

export default async function BrandAnalyticsPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/analytics">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const f = readAnalyticsFilters(await searchParams);
  const [pages, stats] = await Promise.all([
    prisma.page.findMany({ where: { brandId: brand.id, status: { not: "ARCHIVED" } }, orderBy: { title: "asc" }, select: { id: true, title: true, slug: true, status: true } }),
    brandOverview(brand.id, f),
  ]);
  const rows = pages.map((p) => ({ ...p, s: stats.get(p.id) })).sort((a, b) => (b.s?.visitors ?? 0) - (a.s?.visitors ?? 0));
  const total = rows.reduce(
    (t, r) => ({ visitors: t.visitors + (r.s?.visitors ?? 0), pageviews: t.pageviews + (r.s?.pageviews ?? 0), cta: t.cta + (r.s?.ctaVisitors ?? 0), leads: t.leads + (r.s?.leads ?? 0) }),
    { visitors: 0, pageviews: 0, cta: 0, leads: 0 },
  );
  const base = `/app/b/${brand.slug}/analytics`;

  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">Analytics</h1>
        <p className="text-sm text-muted-foreground">Data dari tracker Scail di semua halaman {brand.name}. Bot dan crawler tidak dihitung.</p>
      </div>
      <RangeFilter base={base} from={f.from} to={f.to} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Pengunjung" value={num(total.visitors)} hint="Dijumlah per halaman" />
        <StatTile label="Page view" value={num(total.pageviews)} />
        <StatTile label="Pengunjung klik CTA" value={num(total.cta)} hint={`CTR ${pct(total.cta, total.visitors)}`} />
        <StatTile label="Lead dari form" value={num(total.leads)} hint={`Konversi ${pct(total.leads, total.visitors)}`} />
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Halaman</th>
                <th className="px-4 py-2.5 text-right font-medium">Pengunjung</th>
                <th className="px-4 py-2.5 text-right font-medium">Page view</th>
                <th className="px-4 py-2.5 text-right font-medium">CTR CTA</th>
                <th className="px-4 py-2.5 text-right font-medium">Lead</th>
                <th className="px-4 py-2.5 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-ink">{r.title}</div>
                    <div className="text-xs text-muted-foreground">/{r.slug}{r.status !== "PUBLISHED" ? " · belum live" : ""}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{num(r.s?.visitors ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{num(r.s?.pageviews ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{pct(r.s?.ctaVisitors ?? 0, r.s?.visitors ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{num(r.s?.leads ?? 0)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Link href={`/app/b/${brand.slug}/pages/${r.id}/analytics?from=${f.from}&to=${f.to}`} className="text-sm text-ink underline">
                      Detail
                    </Link>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Belum ada halaman.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </PageBody>
  );
}
