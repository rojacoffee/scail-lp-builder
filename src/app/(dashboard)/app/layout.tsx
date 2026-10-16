import Link from "next/link";
import { LogOut, Shield, Users, LayoutGrid, KeyRound } from "lucide-react";
import { requireUser, listAccessibleBrands } from "@/lib/auth";
import { logoutAction } from "@/app/actions/auth";
import { NavLink } from "@/components/nav-link";

export default async function DashboardLayout({ children }: LayoutProps<"/app">) {
  const user = await requireUser();
  const brands = user.mustChangePassword ? [] : await listAccessibleBrands(user);
  const isSuper = user.platformRole === "SUPER_ADMIN";

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* The wrapper paints the sidebar column full height; the aside itself stays sticky. */}
      <div className="shrink-0 border-b bg-card md:w-64 md:border-r md:border-b-0">
        <aside className="flex flex-col md:sticky md:top-0 md:h-screen">
          <div className="flex items-center gap-2.5 px-5 py-4">
            <div className="grid size-8 place-items-center rounded-lg bg-ink text-sm font-black text-brand">S</div>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-ink">Scail LP Builder</div>
              <div className="text-xs text-muted-foreground">{user.name}</div>
            </div>
          </div>

          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto md:pb-0">
            {!user.mustChangePassword ? (
              <>
                <NavLink href="/app" exact icon={<LayoutGrid className="size-4" />}>
                  Semua brand
                </NavLink>
                {brands.length > 0 ? (
                  <div className="mt-3 hidden px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase md:block">Brand</div>
                ) : null}
                {brands.map((b) => (
                  <NavLink key={b.id} href={`/app/b/${b.slug}`}>
                    <span className="grid size-5 place-items-center rounded bg-brand-muted text-[10px] font-bold text-accent-foreground uppercase">
                      {b.name.slice(0, 1)}
                    </span>
                    <span className="truncate">{b.name}</span>
                    {!b.active ? <span className="ml-auto text-[10px] text-muted-foreground">nonaktif</span> : null}
                  </NavLink>
                ))}
                {isSuper ? (
                  <>
                    <div className="mt-3 hidden px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase md:block">Admin</div>
                    <NavLink href="/app/admin/brands" icon={<Shield className="size-4" />}>
                      Kelola brand
                    </NavLink>
                    <NavLink href="/app/admin/operators" icon={<Users className="size-4" />}>
                      Tim Scail
                    </NavLink>
                  </>
                ) : null}
              </>
            ) : null}
          </nav>

          <div className="flex gap-1 border-t px-3 py-2 md:block md:p-3">
            <Link
              href="/app/akun/password"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <KeyRound className="size-4" /> Ganti password
            </Link>
            <form action={logoutAction}>
              <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                <LogOut className="size-4" /> Keluar
              </button>
            </form>
          </div>
        </aside>
      </div>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
