import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth";
import { loginUrl } from "@/lib/urls";
import { PageBody, PageHeader } from "@/components/page-header";
import { ActiveSwitch, DeleteForever, OperatorBrandToggle, ResetPasswordButton, UpdateBrandForm } from "@/components/admin/forms";
import { Button } from "@/components/ui/button";

export default async function AdminBrandPage({ params }: PageProps<"/app/admin/brands/[brandId]">) {
  await requireSuperAdmin();
  const { brandId } = await params;
  const brand = await prisma.brand.findUnique({
    where: { id: brandId },
    include: { memberships: { include: { user: true } }, domains: { select: { hostname: true } } },
  });
  if (!brand) notFound();
  const account = brand.memberships.find((m) => m.role === "BRAND_ACCOUNT")?.user;
  const operators = await prisma.user.findMany({ where: { platformRole: "OPERATOR", active: true }, orderBy: { name: "asc" } });
  const assigned = new Set(brand.memberships.filter((m) => m.role === "OPERATOR").map((m) => m.userId));
  const url = await loginUrl();

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/app/admin/brands" className="hover:underline">Kelola brand</Link>}
        title={brand.name}
        description={`${brand.slug}.scail.id`}
        actions={
          <Button asChild variant="outline">
            <Link href={`/app/b/${brand.slug}`}>Buka workspace</Link>
          </Button>
        }
      />
      <PageBody>
        <section className="rounded-xl border bg-card p-5 md:p-6">
          <h2 className="mb-4 font-semibold text-ink">Profil brand</h2>
          <UpdateBrandForm brand={brand} />
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border bg-card p-5 md:p-6">
            <h2 className="font-semibold text-ink">Akun brand</h2>
            {account ? (
              <div className="mt-3 space-y-4 text-sm">
                <div>
                  <div className="font-mono">{account.username}</div>
                  <div className="text-xs text-muted-foreground">
                    {account.lastLoginAt ? `Login terakhir ${account.lastLoginAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}` : "Belum pernah login"}
                    {account.mustChangePassword ? " · masih password sementara" : ""}
                  </div>
                </div>
                <ResetPasswordButton userId={account.id} loginUrl={url} />
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Brand ini belum punya akun.</p>
            )}
          </div>
          <div className="rounded-xl border bg-card p-5 md:p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold text-ink">Status brand</h2>
                <p className="text-sm text-muted-foreground">Brand nonaktif: semua halaman offline dan akunnya tidak bisa login.</p>
              </div>
              <ActiveSwitch id={brand.id} active={brand.active} kind="brand" />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-destructive/30 bg-card p-5 md:p-6">
          <h2 className="font-semibold text-ink">Hapus workspace</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Menghapus semua halaman, lead, A/B test, analytics, gambar, dan akun brand {account ? <span className="font-mono">{account.username}</span> : null} selamanya. Tidak bisa dibatalkan. Ekspor lead dulu kalau masih perlu.
          </p>
          <DeleteForever
            kind="brand"
            id={brand.id}
            confirmText={brand.slug}
            disabledReason={
              brand.active
                ? "Nonaktifkan workspace dulu (Status brand di atas) sebelum bisa dihapus."
                : brand.domains.length
                  ? `Hapus domain ${brand.domains.map((d) => d.hostname).join(", ")} dulu di tab Domain workspace ini.`
                  : undefined
            }
          />
        </section>

        <section className="rounded-xl border bg-card p-5 md:p-6">
          <h2 className="font-semibold text-ink">Operator Scail untuk brand ini</h2>
          <p className="mb-3 text-sm text-muted-foreground">Super Admin selalu punya akses. Operator hanya bisa membuka brand yang dicentang.</p>
          {operators.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Belum ada operator. <Link href="/app/admin/operators" className="underline">Buat akun tim Scail</Link>.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {operators.map((op) => (
                <OperatorBrandToggle key={op.id} userId={op.id} brandId={brand.id} assigned={assigned.has(op.id)} label={op.name} />
              ))}
            </div>
          )}
        </section>
      </PageBody>
    </>
  );
}
