import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { HeldLeadActions, LeadNoteForm, LeadStatusSelect } from "@/components/brand/lead-controls";
import { FLAG_LABEL } from "@/lib/lead-guard";

const ATTR_LABEL: Record<string, string> = {
  utm_source: "UTM source",
  utm_medium: "UTM medium",
  utm_campaign: "UTM campaign",
  utm_content: "UTM content",
  utm_term: "UTM term",
  fbclid: "fbclid",
  ttclid: "ttclid",
  gclid: "gclid",
  referrer: "Referrer",
  landing: "Halaman masuk",
};

export default async function LeadDetailPage({ params }: PageProps<"/app/b/[brandSlug]/leads/[leadId]">) {
  const { brandSlug, leadId } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, brandId: brand.id },
    include: {
      page: { select: { title: true, slug: true } },
      pageVersion: { select: { version: true } },
      notes: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (!lead) notFound();
  const f = lead.fields as { values?: Record<string, string>; labels?: Record<string, string> };
  const attr = lead.attribution as Record<string, string>;
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const greeting = encodeURIComponent(`Halo${lead.name ? ` ${lead.name}` : ""}, terima kasih sudah mengisi form ${brand.name}.`);

  return (
    <PageBody>
      <Link href={`/app/b/${brand.slug}/leads`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Semua lead
      </Link>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-lg font-semibold text-ink">{lead.name || lead.phone || "Tanpa nama"}</h1>
                <p className="text-sm text-muted-foreground">
                  Masuk {fmt(lead.createdAt)}
                  {lead.page ? ` dari ${lead.page.title}` : ""}
                  {lead.pageVersion ? ` (v${lead.pageVersion.version})` : ""}
                </p>
              </div>
              {lead.phone ? (
                <Button asChild>
                  <a href={`https://wa.me/${lead.phone}?text=${greeting}`} target="_blank" rel="noopener">
                    <MessageCircle className="size-4" /> Chat WA
                  </a>
                </Button>
              ) : null}
            </div>
            {lead.status === "SUSPECT" ? (
              <div className="mt-4 space-y-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                <p className="text-ink">
                  <b>Ditahan:</b> {FLAG_LABEL[lead.flagReason ?? ""] ?? "Terdeteksi mencurigakan"}. Lead ini belum dikirim ke email, webhook, atau Meta.
                </p>
                <HeldLeadActions leadId={lead.id} held />
              </div>
            ) : lead.status === "PARTIAL" ? (
              <p className="mt-4 rounded-lg bg-muted/60 p-3 text-sm text-ink">
                Baru mengisi langkah 1 dari form 2 langkah, langkah 2 belum dikirim. Kontaknya sudah ada, jadi bisa langsung di-follow up.
              </p>
            ) : null}
            <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {Object.entries(f.values ?? {}).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{f.labels?.[k] ?? k}</dt>
                  <dd className="text-sm break-words whitespace-pre-wrap text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 font-semibold text-ink">Catatan follow up</h2>
            <LeadNoteForm leadId={lead.id} />
            <ul className="mt-4 space-y-3">
              {lead.notes.map((n) => (
                <li key={n.id} className="rounded-lg bg-muted/50 p-3">
                  <p className="text-sm whitespace-pre-wrap text-ink">{n.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{n.user?.name ?? "—"} · {fmt(n.createdAt)}</p>
                </li>
              ))}
              {lead.notes.length === 0 ? <li className="text-sm text-muted-foreground">Belum ada catatan.</li> : null}
            </ul>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 font-semibold text-ink">Status</h2>
            <LeadStatusSelect leadId={lead.id} status={lead.status} />
            {lead.status !== "SUSPECT" && lead.status !== "SPAM" ? (
              <div className="mt-3">
                <HeldLeadActions leadId={lead.id} held={false} />
              </div>
            ) : null}
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 font-semibold text-ink">Sumber</h2>
            {Object.keys(attr ?? {}).length === 0 ? (
              <p className="text-sm text-muted-foreground">Tidak ada data UTM.</p>
            ) : (
              <dl className="space-y-2">
                {Object.entries(attr).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted-foreground">{ATTR_LABEL[k] ?? k}</dt>
                    <dd className="text-sm break-all text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </aside>
      </div>
    </PageBody>
  );
}
