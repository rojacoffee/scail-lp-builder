import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { pageSummary, pageVitals, readAnalyticsFilters } from "@/lib/analytics/queries";
import { PageBody } from "@/components/page-header";
import { RangeFilter } from "@/components/analytics/range-filter";
import { SpeedTestButtons } from "@/components/analytics/speed-test";
import { SPEED_TESTS_PER_BRAND_PER_DAY } from "@/lib/pagespeed";

// Google's Web Vitals thresholds (good up to / poor above), at the 75th percentile.
const VITALS: { key: string; label: string; what: string; good: number; poor: number; unit: "ms" | "" }[] = [
  { key: "LCP", label: "Konten utama tampil (LCP)", what: "Waktu sampai gambar/teks terbesar di layar pertama muncul. Paling berpengaruh ke pengunjung dari iklan.", good: 2500, poor: 4000, unit: "ms" },
  { key: "FCP", label: "Sesuatu mulai tampil (FCP)", what: "Waktu sampai layar tidak putih lagi.", good: 1800, poor: 3000, unit: "ms" },
  { key: "INP", label: "Respon saat diklik (INP)", what: "Jeda antara tap dan halaman bereaksi.", good: 200, poor: 500, unit: "ms" },
  { key: "CLS", label: "Tampilan bergeser (CLS)", what: "Seberapa banyak isi loncat saat dimuat (salah klik).", good: 0.1, poor: 0.25, unit: "" },
  { key: "TTFB", label: "Respon server (TTFB)", what: "Waktu sampai server mulai mengirim halaman.", good: 800, poor: 1800, unit: "ms" },
];

const fmtVal = (v: number, unit: "ms" | "") => (unit === "ms" ? (v >= 1000 ? `${(v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} dtk` : `${v} ms`) : v.toLocaleString("id-ID", { maximumFractionDigits: 2 }));
const rating = (v: number, good: number, poor: number) => (v <= good ? { label: "Bagus", cls: "bg-success/15 text-success" } : v <= poor ? { label: "Perlu dibenahi", cls: "bg-warning/20 text-ink" } : { label: "Lambat", cls: "bg-destructive/15 text-destructive" });

const dayAgo = () => new Date(Date.now() - 24 * 3600_000);

export default async function PageSpeed({ params, searchParams }: PageProps<"/app/b/[brandSlug]/pages/[pageId]/speed">) {
  const { brandSlug, pageId } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const page = await prisma.page.findFirst({ where: { id: pageId, brandId: brand.id, status: { not: "ARCHIVED" } }, include: { publishedVersion: { select: { version: true } } } });
  if (!page) notFound();
  const f = readAnalyticsFilters(sp, 28);
  const [vitals, summary, tests, usedToday] = await Promise.all([
    pageVitals(page.id, f),
    pageSummary(page.id, { ...f, device: null }),
    prisma.speedTest.findMany({ where: { pageId: page.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.speedTest.count({ where: { brandId: brand.id, createdAt: { gte: dayAgo() } } }),
  ]);
  const base = `/app/b/${brand.slug}/pages/${page.id}/speed`;
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const get = (metric: string, device: "m" | "d") => vitals.find((v) => v.metric === metric && v.device === device) ?? null;
  const phoneSamples = get("LCP", "m")?.samples ?? 0;
  const deskSamples = get("LCP", "d")?.samples ?? 0;
  const latest = tests.find((t) => t.status === "DONE");

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}/pages/${page.id}/analytics`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Analytics halaman
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-ink">Kecepatan: {page.title}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Halaman yang lambat bikin banyak klik iklan tidak sampai jadi kunjungan (rasio landing page view per klik link di Ads Manager turun). Dua sumber angka di sini:
          pengalaman pengunjung asli, dan tes Google PageSpeed.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-ink">Pengunjung asli</h2>
            <p className="text-sm text-muted-foreground">
              Diukur di HP dan browser pengunjung yang benar-benar datang, termasuk sinyal dan HP mereka. Angka = 75% kunjungan lebih cepat dari ini (patokan Google).
            </p>
          </div>
        </div>
        <div className="my-4">
          <RangeFilter base={base} from={f.from} to={f.to} selects={[]} />
        </div>
        {phoneSamples + deskSamples === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Belum ada data di rentang ini. Data mulai terkumpul setelah halaman dikunjungi (versi tracker terbaru){summary.pageviews ? `; ${summary.pageviews} page view di rentang ini belum membawa data kecepatan` : ""}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-4 font-medium">Ukuran</th>
                  <th className="py-2 pr-4 font-medium">HP ({phoneSamples.toLocaleString("id-ID")} kunjungan)</th>
                  <th className="py-2 font-medium">Desktop/tablet ({deskSamples.toLocaleString("id-ID")})</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {VITALS.map((m) => (
                  <tr key={m.key} className="align-top">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-ink">{m.label}</div>
                      <div className="max-w-80 text-xs text-muted-foreground">{m.what}</div>
                    </td>
                    {(["m", "d"] as const).map((d) => {
                      const v = get(m.key, d);
                      if (!v) return <td key={d} className="py-3 pr-4 text-muted-foreground">–</td>;
                      const r = rating(v.p75, m.good, m.poor);
                      return (
                        <td key={d} className="py-3 pr-4">
                          <span className="font-semibold text-ink tabular-nums">{fmtVal(v.p75, m.unit)}</span>{" "}
                          <span className={`ml-1 rounded px-1.5 py-0.5 text-xs ${r.cls}`}>{r.label}</span>
                          {v.samples < 30 ? <div className="text-xs text-muted-foreground">baru {v.samples} data, belum stabil</div> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Tes Google PageSpeed (HP)</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Simulasi HP menengah dengan sinyal 4G lambat dari server Google, sama dengan pagespeed.web.dev. Bisa untuk versi live atau draft yang belum dipublish. Sekitar 30-60
          detik per tes, maksimal {SPEED_TESTS_PER_BRAND_PER_DAY} tes per hari per brand (terpakai {usedToday}).
        </p>
        <SpeedTestButtons pageId={page.id} live={page.status === "PUBLISHED"} />
        {latest ? (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-end gap-6">
              <div>
                <div className="text-xs text-muted-foreground">Skor terakhir ({latest.url === "draft" ? "draft" : "live"}, {fmt(latest.createdAt)})</div>
                <div className={`text-4xl font-bold tabular-nums ${(latest.score ?? 0) >= 90 ? "text-success" : (latest.score ?? 0) >= 50 ? "text-warning" : "text-destructive"}`}>{latest.score ?? "–"}</div>
              </div>
              {[
                ["LCP", latest.lcpMs, "ms"],
                ["FCP", latest.fcpMs, "ms"],
                ["Blokir (TBT)", latest.tbtMs, "ms"],
                ["CLS", latest.cls, ""],
              ].map(([label, v, unit]) => (
                <div key={String(label)}>
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="font-semibold text-ink tabular-nums">{v === null || v === undefined ? "–" : fmtVal(Number(v), unit as "ms" | "")}</div>
                </div>
              ))}
            </div>
            {Array.isArray(latest.opportunities) && latest.opportunities.length ? (
              <div>
                <p className="mb-1 text-sm font-medium text-ink">Yang paling bisa dipercepat</p>
                <ul className="space-y-1 text-sm">
                  {(latest.opportunities as { title: string; savingsMs: number }[]).map((o, i) => (
                    <li key={i} className="flex justify-between gap-4 rounded-md bg-muted/50 px-3 py-1.5">
                      <span className="text-ink">{o.title}</span>
                      <span className="whitespace-nowrap text-muted-foreground">hemat ±{fmtVal(o.savingsMs, "ms")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
        {tests.length ? (
          <div className="mt-5 overflow-x-auto">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Riwayat tes</p>
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {tests.map((t) => (
                  <tr key={t.id}>
                    <td className="py-1.5 pr-4 whitespace-nowrap text-muted-foreground">{fmt(t.createdAt)}</td>
                    <td className="py-1.5 pr-4 text-ink">{t.url === "draft" ? "Draft" : "Live"}</td>
                    <td className="py-1.5 pr-4 font-semibold tabular-nums text-ink">{t.status === "DONE" ? t.score : t.status === "RUNNING" ? "berjalan…" : "gagal"}</td>
                    <td className="py-1.5 text-xs text-muted-foreground">{t.status === "DONE" ? `LCP ${t.lcpMs !== null ? fmtVal(t.lcpMs, "ms") : "–"}` : t.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <p className="text-sm text-muted-foreground">
        Cek isi halaman sebelum publish lewat tombol <b>Cek kecepatan</b> di <Link className="underline" href={`/app/editor/${page.id}`}>editor</Link>.
      </p>
    </PageBody>
  );
}
