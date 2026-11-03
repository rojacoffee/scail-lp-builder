import Link from "next/link";
import { Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { LEAD_STATUSES, LEAD_STATUS_LABEL } from "@/lib/lead-status";
import { filterQuery, leadWhere, readLeadFilters } from "@/lib/lead-query";
import { LeadList, LeadNotifyForm } from "@/components/brand/lead-list";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

export default async function LeadsPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/leads">) {
  const { brandSlug } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const f = readLeadFilters(sp);
  const pageNo = Math.max(1, Number(sp.hal) || 1);
  const where = leadWhere(brand.id, f);

  const recipients = await prisma.notifyRecipient.findMany({ where: { brandId: brand.id }, orderBy: { createdAt: "asc" }, select: { email: true, confirmedAt: true } });
  const [leads, total, counts, pages] = await Promise.all([
    prisma.lead.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pageNo - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { page: { select: { title: true } } } }),
    prisma.lead.count({ where }),
    prisma.lead.groupBy({ by: ["status"], where: leadWhere(brand.id, { ...f, status: null }), _count: true }),
    prisma.page.findMany({ where: { brandId: brand.id }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
  ]);
  // Status chip counts respect the other filters; spam and held leads are counted separately.
  const [spamCount, heldCount] = await Promise.all([
    prisma.lead.count({ where: leadWhere(brand.id, { ...f, status: "SPAM" }) }),
    prisma.lead.count({ where: leadWhere(brand.id, { ...f, status: "SUSPECT" }) }),
  ]);
  const countOf = (s: string) => (s === "SPAM" ? spamCount : s === "SUSPECT" ? heldCount : counts.find((c) => c.status === s)?._count ?? 0);
  const base = `/app/b/${brand.slug}/leads`;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const exportQs = (format: string) => filterQuery(f, { format });

  return (
    <PageBody>
      <nav className="flex gap-2 text-sm">
        <span className="rounded-lg border border-primary bg-primary px-3 py-2 text-primary-foreground">Lead dari form</span>
        <Link href={`/app/b/${brand.slug}/buyers`} className="rounded-lg border bg-card px-3 py-2 hover:bg-muted">Data pembeli (notifikasi)</Link>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Lead</h1>
          <p className="text-sm text-muted-foreground">Data dari block Form lead di halaman {brand.name}.</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <a href={`/api/brands/${brand.id}/leads/export${exportQs("xlsx")}`}>
              <Download className="size-4" /> Excel
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={`/api/brands/${brand.id}/leads/export${exportQs("csv")}`}>
              <Download className="size-4" /> CSV
            </a>
          </Button>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-3">
        <LeadNotifyForm brandId={brand.id} recipients={recipients.map((r) => ({ email: r.email, confirmed: !!r.confirmedAt }))} />
      </div>

      <form method="get" className="lead-filters grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 2xl:grid-cols-[minmax(160px,1fr)_minmax(140px,200px)_150px_150px_auto]">
        {f.status ? <input type="hidden" name="status" value={f.status} /> : null}
        <input name="q" defaultValue={f.q} placeholder="Cari nama, nomor, atau email" aria-label="Cari lead" className="h-9 rounded-md border bg-card px-3 text-sm" />
        <select name="page" defaultValue={f.page} aria-label="Halaman" className="h-9 rounded-md border bg-card px-3 text-sm">
          <option value="">Semua halaman</option>
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={f.from} aria-label="Dari tanggal" className="h-9 rounded-md border bg-card px-3 text-sm" />
        <input type="date" name="to" defaultValue={f.to} aria-label="Sampai tanggal" className="h-9 rounded-md border bg-card px-3 text-sm" />
        <div className="flex gap-2">
          <Button type="submit" size="sm" className="h-9">Terapkan</Button>
          {f.q || f.page || f.from || f.to ? (
            <Button asChild size="sm" variant="ghost" className="h-9">
              <Link href={`${base}${filterQuery({ ...f, q: "", page: "", from: "", to: "" })}`}>Reset</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <nav className="flex gap-2 overflow-x-auto pb-1">
        <Link href={`${base}${filterQuery({ ...f, status: null })}`} className={cn("inline-flex min-h-11 items-center rounded-lg border px-3 py-2 text-sm whitespace-nowrap", !f.status ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
          Semua ({counts.reduce((n, c) => n + c._count, 0)})
        </Link>
        {LEAD_STATUSES.map((s) => (
          <Link key={s} href={`${base}${filterQuery({ ...f, status: s })}`} className={cn("inline-flex min-h-11 items-center rounded-lg border px-3 py-2 text-sm whitespace-nowrap", f.status === s ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
            {LEAD_STATUS_LABEL[s]} ({countOf(s)})
          </Link>
        ))}
      </nav>

      {leads.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          {f.status || f.q || f.page || f.from || f.to ? "Tidak ada lead yang cocok dengan filter." : "Belum ada lead. Tambahkan block Form lead di halaman lalu publish."}
        </div>
      ) : (
        <LeadList
          brandId={brand.id}
          base={base}
          leads={leads.map((l) => {
            const a = l.attribution as Record<string, string>;
            return {
              id: l.id,
              name: l.name || l.phone || l.email || "Tanpa nama",
              phone: l.phone,
              status: l.status,
              page: l.page?.title ?? null,
              source: a?.utm_source ? `${a.utm_source}${a.utm_campaign ? ` · ${a.utm_campaign}` : ""}` : null,
              at: l.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }),
            };
          })}
        />
      )}

      {lastPage > 1 ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          {pageNo > 1 ? <Link className="rounded-md border bg-card px-3 py-1" href={`${base}${filterQuery(f, { hal: String(pageNo - 1) })}`}>Sebelumnya</Link> : null}
          <span className="text-muted-foreground">Halaman {pageNo} dari {lastPage}</span>
          {pageNo < lastPage ? <Link className="rounded-md border bg-card px-3 py-1" href={`${base}${filterQuery(f, { hal: String(pageNo + 1) })}`}>Berikutnya</Link> : null}
        </div>
      ) : null}
    </PageBody>
  );
}
