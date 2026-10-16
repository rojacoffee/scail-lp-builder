import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { listZoneRecords } from "@/lib/domains";
import { brandPageUrl } from "@/lib/hosts";
import { PageBody } from "@/components/page-header";
import { AddDomainForm, DomainCard } from "@/components/brand/domains";

export default async function DomainsPage({ params }: PageProps<"/app/b/[brandSlug]/domains">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const [domains, pages] = await Promise.all([
    prisma.domain.findMany({ where: { brandId: brand.id }, orderBy: { createdAt: "asc" } }),
    prisma.page.findMany({ where: { brandId: brand.id, status: { not: "ARCHIVED" } }, orderBy: { title: "asc" }, select: { id: true, title: true, slug: true } }),
  ]);
  // Records are only needed while the user reviews them.
  const records = Object.fromEntries(
    await Promise.all(
      domains.filter((d) => d.status === "AWAITING_REVIEW" && d.cfZoneId).map(async (d) => [d.id, await listZoneRecords(d.cfZoneId!)] as const),
    ),
  );

  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">Domain</h1>
        <p className="text-sm text-muted-foreground">
          Semua halaman sudah aktif di <span className="font-medium text-ink">{brandPageUrl(brand.slug, null).replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>. Tambahkan domain sendiri
          (domain utama atau subdomain) dengan mengganti nameserver, atau subdomain lewat satu record CNAME.
        </p>
      </div>
      {domains.length === 0 ? (
        <section className="rounded-xl border bg-card p-5 md:p-6">
          <h2 className="mb-4 font-semibold text-ink">Hubungkan domain</h2>
          <AddDomainForm brandId={brand.id} pages={pages} saasEnabled={process.env.SAAS_ENABLED === "true"} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Satu brand memakai satu domain. Lepas domain di bawah kalau mau menggantinya.</p>
      )}
      {domains.map((d) => (
        <DomainCard
          key={d.id}
          domain={{
            id: d.id,
            hostname: d.hostname,
            zoneName: d.zoneName,
            status: d.status,
            nameServers: d.nameServers,
            currentNs: d.currentNs,
            homePageId: d.homePageId,
            kind: d.kind,
            dnsInstructions: d.dnsInstructions as { type: string; name: string; value: string; note: string }[],
            lastCheckedAt: d.lastCheckedAt?.toISOString() ?? null,
            lastError: d.lastError,
          }}
          records={records[d.id] ?? []}
          pages={pages}
        />
      ))}
    </PageBody>
  );
}
