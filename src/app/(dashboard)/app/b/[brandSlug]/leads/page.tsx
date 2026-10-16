import Link from "next/link";
import { Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LEAD_STATUSES, LEAD_STATUS_LABEL, type LeadStatusValue } from "@/lib/lead-status";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

export default async function LeadsPage({ params, searchParams }: PageProps<"/app/b/[brandSlug]/leads">) {
  const { brandSlug } = await params;
  const sp = await searchParams;
  const { brand } = await requireBrandBySlug(brandSlug);
  const status = typeof sp.status === "string" && (LEAD_STATUSES as readonly string[]).includes(sp.status) ? (sp.status as LeadStatusValue) : null;
  const pageNo = Math.max(1, Number(sp.hal) || 1);

  const where = { brandId: brand.id, ...(status ? { status } : { status: { not: "SPAM" as const } }) };
  const [leads, total, counts] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (pageNo - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { page: { select: { title: true } } },
    }),
    prisma.lead.count({ where }),
    prisma.lead.groupBy({ by: ["status"], where: { brandId: brand.id }, _count: true }),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const base = `/app/b/${brand.slug}/leads`;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <PageBody>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Lead</h1>
          <p className="text-sm text-muted-foreground">Data dari block Form lead di halaman {brand.name}.</p>
        </div>
        <Button asChild variant="outline">
          <a href={`/api/brands/${brand.id}/leads/export`}>
            <Download className="size-4" /> Export CSV
          </a>
        </Button>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-1">
        <Link href={base} className={cn("rounded-full border px-3 py-1 text-sm whitespace-nowrap", !status ? "border-ink bg-ink text-white" : "bg-card hover:bg-muted")}>
          Semua ({counts.filter((c) => c.status !== "SPAM").reduce((n, c) => n + c._count, 0)})
        </Link>
        {LEAD_STATUSES.map((s) => (
          <Link key={s} href={`${base}?status=${s}`} className={cn("rounded-full border px-3 py-1 text-sm whitespace-nowrap", status === s ? "border-ink bg-ink text-white" : "bg-card hover:bg-muted")}>
            {LEAD_STATUS_LABEL[s]} ({countOf(s)})
          </Link>
        ))}
      </nav>

      {leads.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          {status ? "Tidak ada lead dengan status ini." : "Belum ada lead. Tambahkan block Form lead di halaman lalu publish."}
        </div>
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {leads.map((l) => {
            const a = l.attribution as Record<string, string>;
            return (
              <Link key={l.id} href={`${base}/${l.id}`} className="flex flex-col gap-1 p-4 hover:bg-muted/40 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{l.name || l.phone || l.email || "Tanpa nama"}</span>
                    <Badge variant={l.status === "NEW" ? "default" : "secondary"}>{LEAD_STATUS_LABEL[l.status as LeadStatusValue]}</Badge>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {l.phone ? <span>{l.phone}</span> : null}
                    {l.page ? <span>{l.page.title}</span> : null}
                    {a?.utm_source ? <span>{a.utm_source}{a.utm_campaign ? ` · ${a.utm_campaign}` : ""}</span> : null}
                  </div>
                </div>
                <time className="text-xs text-muted-foreground">
                  {l.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}
                </time>
              </Link>
            );
          })}
        </div>
      )}

      {pages > 1 ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          {pageNo > 1 ? <Link className="rounded-md border bg-card px-3 py-1" href={`${base}?${new URLSearchParams({ ...(status ? { status } : {}), hal: String(pageNo - 1) })}`}>Sebelumnya</Link> : null}
          <span className="text-muted-foreground">Halaman {pageNo} dari {pages}</span>
          {pageNo < pages ? <Link className="rounded-md border bg-card px-3 py-1" href={`${base}?${new URLSearchParams({ ...(status ? { status } : {}), hal: String(pageNo + 1) })}`}>Berikutnya</Link> : null}
        </div>
      ) : null}
    </PageBody>
  );
}
