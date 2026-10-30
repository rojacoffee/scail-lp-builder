import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth";
import { loginUrl } from "@/lib/urls";
import { PageBody, PageHeader } from "@/components/page-header";
import { ActiveSwitch, CreateOperatorForm, DeleteForever, OperatorBrandToggle, ResetPasswordButton } from "@/components/admin/forms";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Tim Scail" };

export default async function OperatorsPage() {
  const me = await requireSuperAdmin();
  const [staff, brands] = await Promise.all([
    prisma.user.findMany({
      where: { platformRole: { in: ["SUPER_ADMIN", "OPERATOR"] } },
      orderBy: [{ platformRole: "asc" }, { name: "asc" }],
      include: { memberships: true },
    }),
    prisma.brand.findMany({ orderBy: { name: "asc" } }),
  ]);
  const url = await loginUrl();

  return (
    <>
      <PageHeader title="Tim Scail" description="Akun internal Scail. Operator hanya bisa membuka brand yang di-assign." />
      <PageBody>
        <section className="rounded-xl border bg-card p-5 md:p-6">
          <h2 className="mb-4 font-semibold text-ink">Akun baru</h2>
          <CreateOperatorForm loginUrl={url} />
        </section>
        <div className="space-y-3">
          {staff.map((u) => (
            <section key={u.id} className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-medium text-ink">
                    {u.name}
                    <Badge variant={u.platformRole === "SUPER_ADMIN" ? "default" : "secondary"}>{u.platformRole === "SUPER_ADMIN" ? "Super Admin" : "Operator"}</Badge>
                    {u.id === me.id ? <span className="text-xs text-muted-foreground">(kamu)</span> : null}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">{u.username}</div>
                </div>
                {u.id !== me.id ? (
                  <div className="flex items-center gap-4">
                    <ResetPasswordButton userId={u.id} loginUrl={url} />
                    <ActiveSwitch id={u.id} active={u.active} kind="user" />
                  </div>
                ) : null}
              </div>
              {u.id !== me.id ? (
                <div className="mt-4">
                  <DeleteForever kind="user" id={u.id} confirmText={u.username} />
                </div>
              ) : null}
              {u.platformRole === "OPERATOR" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {brands.map((b) => (
                    <OperatorBrandToggle key={b.id} userId={u.id} brandId={b.id} assigned={u.memberships.some((m) => m.brandId === b.id)} label={b.name} />
                  ))}
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </PageBody>
    </>
  );
}
