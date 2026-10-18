import { Shield, Users, LayoutGrid } from "lucide-react";
import { requireUser, listAccessibleBrands } from "@/lib/auth";
import { NavLink } from "@/components/nav-link";
import { DashboardShell } from "@/components/dashboard-shell";

export default async function DashboardLayout({ children }: LayoutProps<"/app">) {
  const user = await requireUser();
  const brands = user.mustChangePassword ? [] : await listAccessibleBrands(user);
  const isSuper = user.platformRole === "SUPER_ADMIN";
  const navigation = !user.mustChangePassword ? (
    <>
      <NavLink href="/app" exact icon={<LayoutGrid className="size-4" />}>Semua brand</NavLink>
      {brands.length > 0 ? <p className="nav-section-label">Workspace brand</p> : null}
      {brands.map((b) => (
        <NavLink key={b.id} href={`/app/b/${b.slug}`}>
          <span className="brand-initial" aria-hidden="true">{b.name.slice(0, 1)}</span>
          <span className="min-w-0 truncate">{b.name}</span>
          {!b.active ? <span className="ml-auto text-[10px] text-muted-foreground">nonaktif</span> : null}
        </NavLink>
      ))}
      {isSuper ? <>
        <p className="nav-section-label">Administrasi</p>
        <NavLink href="/app/admin/brands" icon={<Shield className="size-4" />}>Kelola brand</NavLink>
        <NavLink href="/app/admin/operators" icon={<Users className="size-4" />}>Tim Scail</NavLink>
      </> : null}
    </>
  ) : null;
  return <DashboardShell name={user.name} navigation={navigation}>{children}</DashboardShell>;
}
