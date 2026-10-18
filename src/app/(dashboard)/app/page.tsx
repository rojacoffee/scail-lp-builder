import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { isScailStaff, listAccessibleBrands, requireActiveUser } from "@/lib/auth";
import { PageBody, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export default async function AppHome() {
  const user = await requireActiveUser();
  const brands = await listAccessibleBrands(user);
  // A brand account has exactly one workspace: go straight to it.
  if (!isScailStaff(user) && brands.length === 1) redirect(`/app/b/${brands[0].slug}`);

  const counts = await prisma.page.groupBy({
    by: ["brandId", "status"],
    where: { brandId: { in: brands.map((b) => b.id) }, status: { not: "ARCHIVED" } },
    _count: true,
  });
  const countFor = (brandId: string, status?: string) =>
    counts.filter((c) => c.brandId === brandId && (!status || c.status === status)).reduce((n, c) => n + c._count, 0);

  return (
    <>
      <PageHeader
        title="Semua brand"
        description="Pilih brand untuk mengelola landing page-nya."
        actions={
          user.platformRole === "SUPER_ADMIN" ? (
            <Button asChild>
              <Link href="/app/admin/brands">Tambah brand</Link>
            </Button>
          ) : null
        }
      />
      <PageBody>
        {brands.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            Belum ada brand yang bisa kamu akses.
          </div>
        ) : (
          <div className="brand-home-grid">
            {brands.map((b) => (
              <Link key={b.id} href={`/app/b/${b.slug}`} className="brand-card group">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="brand-header-avatar shrink-0">{b.name.slice(0, 1)}</div>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-ink">{b.name}</div>
                      <div className="break-all text-xs text-muted-foreground">{b.slug}.scail.id</div>
                    </div>
                  </div>
                  {!b.active ? <span className="text-xs text-destructive">Nonaktif</span> : null}
                </div>
                <div className="brand-card-metrics">
                  <div><strong>{countFor(b.id)}</strong><span>Halaman</span></div>
                  <div><strong>{countFor(b.id, "PUBLISHED")}</strong><span>Sudah live</span></div>
                </div>
                <div className="brand-card-open"><span>Buka workspace</span><ArrowRight size={18} /></div>
              </Link>
            ))}
          </div>
        )}
      </PageBody>
    </>
  );
}
