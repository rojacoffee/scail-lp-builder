import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth";
import { loginUrl } from "@/lib/urls";
import { PageBody, PageHeader } from "@/components/page-header";
import { CreateBrandForm } from "@/components/admin/forms";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Kelola brand" };

export default async function AdminBrandsPage() {
  await requireSuperAdmin();
  const accounts = await prisma.user.findMany({
    where: { active: true, platformRole: { in: ["OPERATOR", "NONE"] } },
    orderBy: [{ platformRole: "asc" }, { name: "asc" }],
    select: { id: true, name: true, username: true, platformRole: true },
  });
  const brands = await prisma.brand.findMany({
    orderBy: { createdAt: "desc" },
    include: { memberships: { where: { role: "BRAND_ACCOUNT" }, include: { user: true } }, _count: { select: { pages: true } } },
  });
  return (
    <>
      <PageHeader title="Kelola brand" description="Buat brand baru, dengan akun login baru atau akses dari akun yang sudah ada." />
      <PageBody>
        <section className="rounded-xl border bg-card p-5 md:p-6">
          <h2 className="mb-4 font-semibold text-ink">Brand baru</h2>
          <CreateBrandForm
            loginUrl={await loginUrl()}
            rootDomain={process.env.ROOT_DOMAIN ?? "scail.id"}
            accounts={accounts.map((a) => ({ id: a.id, name: a.name, username: a.username, kind: a.platformRole === "OPERATOR" ? "operator" : "brand" }))}
          />
        </section>
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Brand</th>
                  <th className="px-4 py-2.5 font-medium">Subdomain</th>
                  <th className="px-4 py-2.5 font-medium">Akun</th>
                  <th className="px-4 py-2.5 font-medium">Halaman</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {brands.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link href={`/app/admin/brands/${b.id}`} className="font-medium text-ink hover:underline">{b.name}</Link>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{b.slug}.scail.id</td>
                    <td className="px-4 py-3 font-mono text-xs">{b.memberships[0]?.user.username ?? "–"}</td>
                    <td className="px-4 py-3">{b._count.pages}</td>
                    <td className="px-4 py-3">{b.active ? <Badge variant="secondary">Aktif</Badge> : <Badge variant="destructive">Nonaktif</Badge>}</td>
                  </tr>
                ))}
                {brands.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Belum ada brand.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </PageBody>
    </>
  );
}
