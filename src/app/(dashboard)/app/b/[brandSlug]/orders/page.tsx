import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { CapiBadge, CsLinks, OrderWaSettings, WaOrderActions, WaOrderDesk } from "@/components/brand/wa-orders";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RangeFilter } from "@/components/analytics/range-filter";
import { readAnalyticsFilters } from "@/lib/analytics/queries";
import { csLinkToken } from "@/lib/cs-links";
import { readCapiTokens } from "@/lib/capi";
import { readOrderWa, waReport } from "@/lib/wa-orders";
import { createWaOrderAction, findWaClickAction, listWaClicksAction } from "@/app/actions/wa-orders";

const MATCH_LABEL: Record<string, string> = { CODE: "Kode", TIME: "Jam klik", NONE: "Tanpa klik" };
const dayStart = () => new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+07:00");

const BY_LABEL = { campaign: "Kampanye (UTM campaign)", content: "Iklan (UTM content)", page: "Halaman" } as const;
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%` : "–");

export default async function OrdersPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/orders">) {
  const { brandSlug } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const f = readAnalyticsFilters(sp, 7);
  const by = sp.by === "content" || sp.by === "page" ? sp.by : "campaign";
  const today = dayStart();
  const [orders, tracking, clicksToday, ordersToday, report, csLinks] = await Promise.all([
    prisma.waOrder.findMany({
      where: { brandId: brand.id },
      orderBy: { paidAt: "desc" },
      take: 50,
      include: { click: { select: { utm: true } } },
    }),
    prisma.trackingConfig.findUnique({ where: { brandId: brand.id } }),
    prisma.waClick.count({ where: { brandId: brand.id, createdAt: { gte: today } } }),
    prisma.waOrder.aggregate({ where: { brandId: brand.id, status: "PAID", paidAt: { gte: today } }, _count: true, _sum: { value: true } }),
    waReport(brand.id, f.from, f.to, by),
    prisma.csLink.findMany({ where: { brandId: brand.id, active: true }, orderBy: { createdAt: "asc" }, include: { _count: { select: { orders: true } } } }),
  ]);
  const settings = readOrderWa(brand.orderWa);
  const tokens = readCapiTokens(tracking?.metaCapiTokenEnc);
  const pixelsWithToken = (tracking?.metaPixelIds ?? []).filter((id) => tokens[id]);
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const base = `/app/b/${brand.slug}`;

  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">Order WA</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Tandai order dari WhatsApp yang sudah dibayar. Order dikirim ke Meta sebagai Purchase dengan nilainya, jadi Ads Manager menghitung omzet dari iklan.
        </p>
      </div>

      {pixelsWithToken.length === 0 ? (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-ink">
          Workspace ini belum punya token Conversions API untuk pixelnya, jadi order hanya tercatat di sini dan tidak dikirim ke Meta. Isi tokennya di{" "}
          <Link href={`${base}/tracking`} className="underline">Pixel &amp; kode</Link>.
        </div>
      ) : null}
      {!settings.enabled ? (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-ink">
          Pencatatan klik WA sedang mati, jadi pesan pembeli tidak membawa kode. Nyalakan di pengaturan di bawah.
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="stat-tile"><div className="text-xs text-muted-foreground">Klik WA hari ini</div><div className="stat-tile-value text-ink">{clicksToday.toLocaleString("id-ID")}</div></div>
        <div className="stat-tile"><div className="text-xs text-muted-foreground">Order hari ini</div><div className="stat-tile-value text-ink">{ordersToday._count.toLocaleString("id-ID")}</div></div>
        <div className="stat-tile col-span-2 sm:col-span-1"><div className="text-xs text-muted-foreground">Omzet hari ini</div><div className="stat-tile-value text-ink">Rp{(ordersToday._sum.value ?? 0).toLocaleString("id-ID")}</div></div>
      </div>

      <section className="max-w-2xl rounded-xl border bg-card p-5 md:p-6">
        <h2 className="mb-4 font-semibold text-ink">Tandai order terbayar</h2>
        <WaOrderDesk
          find={findWaClickAction.bind(null, brand.id)}
          list={listWaClicksAction.bind(null, brand.id)}
          create={createWaOrderAction.bind(null, brand.id)}
        />
      </section>

      <section className="rounded-xl border bg-card p-5 md:p-6">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-ink">Laporan klik → order</h2>
            <p className="text-sm text-muted-foreground">Order dihitung ke kampanye/iklan dari klik yang dicocokkan. Tanggal klik dan tanggal bayar mengikuti rentang yang dipilih.</p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/brands/${brand.id}/orders/export?format=xlsx&from=${f.from}&to=${f.to}`}><Download className="size-4" /> Excel</a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/brands/${brand.id}/orders/export?format=csv&from=${f.from}&to=${f.to}`}><Download className="size-4" /> CSV</a>
            </Button>
          </div>
        </div>
        <RangeFilter
          base={`${base}/orders`}
          from={f.from}
          to={f.to}
          selects={[{ name: "by", label: "Kelompokkan", value: by, options: (Object.keys(BY_LABEL) as (keyof typeof BY_LABEL)[]).map((k) => ({ value: k, label: BY_LABEL[k] })) }]}
        />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="stat-tile"><div className="text-xs text-muted-foreground">Klik WA</div><div className="stat-tile-value text-ink">{report.total.clicks.toLocaleString("id-ID")}</div></div>
          <div className="stat-tile"><div className="text-xs text-muted-foreground">Order</div><div className="stat-tile-value text-ink">{report.total.orders.toLocaleString("id-ID")}</div></div>
          <div className="stat-tile col-span-2"><div className="text-xs text-muted-foreground">Omzet</div><div className="stat-tile-value text-ink">Rp{report.total.revenue.toLocaleString("id-ID")}</div></div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium">{BY_LABEL[by]}</th>
                <th className="py-2 pr-4 text-right font-medium">Klik WA</th>
                <th className="py-2 pr-4 text-right font-medium">Order</th>
                <th className="py-2 pr-4 text-right font-medium">Klik → order</th>
                <th className="py-2 pr-4 text-right font-medium">Omzet</th>
                <th className="py-2 text-right font-medium">Rata-rata order</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {report.rows.map((r) => (
                <tr key={r.key}>
                  <td className="max-w-64 py-2 pr-4 break-words text-ink">{r.key}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{r.clicks.toLocaleString("id-ID")}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{r.orders.toLocaleString("id-ID")}{r.cancelled ? <span className="text-xs text-muted-foreground"> (+{r.cancelled} batal)</span> : null}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{pct(r.orders, r.clicks)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-ink">Rp{r.revenue.toLocaleString("id-ID")}</td>
                  <td className="py-2 text-right tabular-nums">{r.orders ? `Rp${Math.round(r.revenue / r.orders).toLocaleString("id-ID")}` : "–"}</td>
                </tr>
              ))}
              {report.unmatched.orders ? (
                <tr className="text-muted-foreground">
                  <td className="py-2 pr-4">Order tanpa klik</td>
                  <td className="py-2 pr-4 text-right">–</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{report.unmatched.orders.toLocaleString("id-ID")}</td>
                  <td className="py-2 pr-4 text-right">–</td>
                  <td className="py-2 pr-4 text-right tabular-nums">Rp{report.unmatched.revenue.toLocaleString("id-ID")}</td>
                  <td className="py-2 text-right">–</td>
                </tr>
              ) : null}
              {report.rows.length === 0 && !report.unmatched.orders ? (
                <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">Belum ada klik WA atau order di rentang ini.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <h2 className="p-5 pb-3 font-semibold text-ink">Order terakhir</h2>
        {orders.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted-foreground">Belum ada order.</p>
        ) : (
          <div className="overflow-x-auto border-t">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Bayar</th>
                  <th className="px-4 py-2 font-medium">Pembeli</th>
                  <th className="px-4 py-2 font-medium">Nilai</th>
                  <th className="px-4 py-2 font-medium">Dari</th>
                  <th className="px-4 py-2 font-medium">Meta</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {orders.map((o) => {
                  const u = (o.click?.utm ?? {}) as Record<string, string>;
                  return (
                    <tr key={o.id} className={`align-top ${o.status === "CANCELLED" ? "opacity-60" : ""}`}>
                      <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{fmt(o.paidAt)}</td>
                      <td className="px-4 py-2">
                        <div className="text-ink">{o.buyerName || o.buyerPhone}</div>
                        <div className="text-xs text-muted-foreground">{[o.buyerName ? o.buyerPhone : null, o.buyerCity, o.items].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap tabular-nums text-ink">
                        Rp{o.value.toLocaleString("id-ID")}
                        {o.status === "CANCELLED" ? <div className="text-xs text-destructive">Dibatalkan</div> : null}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        <div>{MATCH_LABEL[o.matchMethod]}{o.csName ? ` · ${o.csName}` : ""}</div>
                        {u.campaign ? <div className="text-ink">{u.campaign}</div> : null}
                        {u.content ? <div>{u.content}</div> : null}
                      </td>
                      <td className="px-4 py-2"><CapiBadge status={o.capiStatus} error={o.capiError} /></td>
                      <td className="px-2 py-1"><WaOrderActions orderId={o.id} capiStatus={o.capiStatus} cancelled={o.status === "CANCELLED"} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="max-w-2xl rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Link untuk tim CS</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Tim CS bisa menandai order dari link ini tanpa akun LP builder. Mereka masuk dengan nama dan PIN 6 angka, lalu akses tersimpan 12 jam di HP-nya. Mereka hanya
          melihat form order dan order hari ini dari link itu.
        </p>
        <CsLinks
          brandId={brand.id}
          links={csLinks.map((l) => {
            const token = csLinkToken(l.tokenEnc);
            return { id: l.id, label: l.label, url: token ? `https://${process.env.APP_HOST || "lp.scail.id"}/cs/${token}` : null, lastUsed: l.lastUsedAt ? fmt(l.lastUsedAt) : null, orders: l._count.orders };
          })}
        />
      </section>

      <section className="max-w-2xl rounded-xl border bg-card p-5 md:p-6">
        <h2 className="mb-4 font-semibold text-ink">Pengaturan</h2>
        <OrderWaSettings brandId={brand.id} initial={settings} />
      </section>
    </PageBody>
  );
}
