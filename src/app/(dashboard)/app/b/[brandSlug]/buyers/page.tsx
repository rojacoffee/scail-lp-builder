import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { BuyerAddForm, BuyerImport, DeleteBuyers } from "@/components/brand/buyers";
import { SOURCE_LABEL, cleanCity, maskName } from "@/lib/buyers";

const PAGE_SIZE = 100;

export default async function BuyersPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/buyers">) {
  const { brandSlug } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const pageNo = Math.max(1, Number(sp.hal) || 1);
  const [buyers, total, bySource, batches] = await Promise.all([
    prisma.buyerProof.findMany({ where: { brandId: brand.id }, orderBy: { orderedAt: "desc" }, skip: (pageNo - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.buyerProof.count({ where: { brandId: brand.id } }),
    prisma.buyerProof.groupBy({ by: ["source"], where: { brandId: brand.id }, _count: true }),
    prisma.buyerProof.groupBy({ by: ["batchId", "source"], where: { brandId: brand.id, batchId: { not: null } }, _count: true, _min: { createdAt: true }, orderBy: { _min: { createdAt: "desc" } }, take: 10 }),
  ]);
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const base = `/app/b/${brand.slug}`;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <PageBody>
      <nav className="flex gap-2 text-sm">
        <Link href={`${base}/leads`} className="rounded-lg border bg-card px-3 py-2 hover:bg-muted">Lead dari form</Link>
        <span className="rounded-lg border border-primary bg-primary px-3 py-2 text-primary-foreground">Data pembeli (notifikasi)</span>
      </nav>
      <div>
        <h1 className="text-lg font-semibold text-ink">Data pembeli</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Pembeli asli dari Shopee, TikTok Shop, WhatsApp, atau toko offline. Dipakai block <b>Notifikasi pembeli</b> (&quot;Rina S. dari Bandung baru beli…&quot;). Di
          halaman, nama disamarkan dan waktu order ditampilkan sesuai data. Yang disimpan hanya nama, kota, produk, dan waktu order.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Import dari file pesanan</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Export pesanan dari Seller Centre Shopee atau TikTok Shop (.xlsx), atau file .csv dari catatan sendiri. Kolomnya dicocokkan otomatis, bisa diubah sebelum import.
        </p>
        <BuyerImport brandId={brand.id} />
      </section>

      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="mb-4 font-semibold text-ink">Tambah manual</h2>
        <BuyerAddForm brandId={brand.id} />
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
          <div>
            <h2 className="font-semibold text-ink">{total.toLocaleString("id-ID")} pembeli tersimpan</h2>
            <p className="text-xs text-muted-foreground">{bySource.map((s) => `${SOURCE_LABEL[s.source]} ${s._count.toLocaleString("id-ID")}`).join(" · ") || "Belum ada data."}</p>
          </div>
          {total > 0 ? <DeleteBuyers brandId={brand.id} target={{ all: true }} label="Hapus semua" confirmText={`Hapus semua ${total} data pembeli? Tidak bisa dibatalkan.`} /> : null}
        </div>
        {batches.length ? (
          <div className="border-t px-5 py-3">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Import terakhir</p>
            <ul className="space-y-1 text-sm">
              {batches.map((b) => (
                <li key={b.batchId} className="flex flex-wrap items-center gap-x-3">
                  <span className="text-ink">{SOURCE_LABEL[b.source]} · {b._count.toLocaleString("id-ID")} pembeli</span>
                  <span className="text-xs text-muted-foreground">{b._min.createdAt ? fmt(b._min.createdAt) : ""}</span>
                  <DeleteBuyers brandId={brand.id} target={{ batchId: b.batchId! }} label="Hapus import ini" confirmText={`Hapus ${b._count} pembeli dari import ini?`} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {buyers.length ? (
          <div className="overflow-x-auto border-t">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Nama (tampil sebagai)</th>
                  <th className="px-4 py-2 font-medium">Kota</th>
                  <th className="px-4 py-2 font-medium">Produk</th>
                  <th className="px-4 py-2 font-medium">Sumber</th>
                  <th className="px-4 py-2 font-medium">Waktu order</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {buyers.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2">
                      <div className="text-ink">{b.name}</div>
                      <div className="text-xs text-muted-foreground">{maskName(b.name)}</div>
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{cleanCity(b.city) ?? "—"}</td>
                    <td className="max-w-64 px-4 py-2 text-ink">{b.product ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{SOURCE_LABEL[b.source]}</td>
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{fmt(b.orderedAt)}</td>
                    <td className="px-2 py-1 text-right">
                      <DeleteBuyers brandId={brand.id} target={{ ids: [b.id] }} label="" confirmText={`Hapus ${b.name}?`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {lastPage > 1 ? (
          <div className="flex items-center justify-center gap-2 border-t p-3 text-sm">
            {pageNo > 1 ? <Link className="rounded-md border bg-card px-3 py-1" href={`${base}/buyers?hal=${pageNo - 1}`}>Sebelumnya</Link> : null}
            <span className="text-muted-foreground">Halaman {pageNo} dari {lastPage}</span>
            {pageNo < lastPage ? <Link className="rounded-md border bg-card px-3 py-1" href={`${base}/buyers?hal=${pageNo + 1}`}>Berikutnya</Link> : null}
          </div>
        ) : null}
      </section>
    </PageBody>
  );
}
