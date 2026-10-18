import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FileText } from "lucide-react";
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {brands.map((b) => (
              <Link key={b.id} href={`/app/b/${b.slug}`} className="brand-card group">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="brand-header-avatar shrink-0">{b.name.slice(0, 1)}</div>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-ink">{b.name}</div>
                      <div className="text-xs text-muted-foreground">{b.slug}.scail.id</div>
                    </div>
                  </div>
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>
                <div className="flex flex-wrap items-center gap-4 border-t pt-4 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="size-3.5" /> {countFor(b.id)} halaman
                  </span>
                  <span>{countFor(b.id, "PUBLISHED")} live</span>
                  {!b.active ? <span className="text-destructive">Nonaktif</span> : null}
                </div>
              </Link>
            ))}
          </div>
        )}
      </PageBody>
    </>
  );
}
