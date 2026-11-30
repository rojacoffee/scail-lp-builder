import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { CapiBadge, OrderWaSettings, WaOrderActions, WaOrderDesk } from "@/components/brand/wa-orders";
import { readCapiTokens } from "@/lib/capi";
import { readOrderWa } from "@/lib/wa-orders";

const MATCH_LABEL: Record<string, string> = { CODE: "Kode", TIME: "Jam klik", NONE: "Tanpa klik" };
const dayStart = () => new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+07:00");

export default async function OrdersPage({ params }: PageProps<"/app/b/[brandSlug]/orders">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const today = dayStart();
  const [orders, tracking, clicksToday, ordersToday] = await Promise.all([
    prisma.waOrder.findMany({
      where: { brandId: brand.id },
      orderBy: { paidAt: "desc" },
      take: 50,
      include: { click: { select: { utm: true } } },
    }),
    prisma.trackingConfig.findUnique({ where: { brandId: brand.id } }),
    prisma.waClick.count({ where: { brandId: brand.id, createdAt: { gte: today } } }),
    prisma.waOrder.aggregate({ where: { brandId: brand.id, status: "PAID", paidAt: { gte: today } }, _count: true, _sum: { value: true } }),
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
        <WaOrderDesk brandId={brand.id} />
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
                        <div>{MATCH_LABEL[o.matchMethod]}</div>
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
        <h2 className="mb-4 font-semibold text-ink">Pengaturan</h2>
        <OrderWaSettings brandId={brand.id} initial={settings} />
      </section>
    </PageBody>
  );
}
