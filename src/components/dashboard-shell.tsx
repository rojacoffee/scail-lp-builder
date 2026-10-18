"use client";
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Menu, KeyRound } from "lucide-react";
import { usePathname } from "next/navigation";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScailLogo } from "@/components/scail-logo";
import { ThemeSwitch } from "@/components/theme-switch";
import { LogoutButton } from "@/components/logout-button";

function Account({ name }: { name: string }) {
  return (
    <div className="shell-account">
      <div className="flex min-w-0 items-center gap-3 px-2 pb-3">
        <span className="account-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
      </div>
      <Link href="/app/akun/password" className="account-link"><KeyRound size={16} />Ganti password</Link>
      <LogoutButton />
      <div className="mt-4 flex items-center justify-between gap-2 border-t pt-4">
        <span className="text-xs text-muted-foreground">Tampilan</span><ThemeSwitch />
      </div>
    </div>
  );
}

export function DashboardShell({ navigation, name, children }: { navigation: ReactNode; name: string; children: ReactNode }) {
  const pathname = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const open = menuPath === pathname;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Lewati navigasi</a>
      <aside className="desktop-sidebar">
        <Link href="/app" className="shell-brand" aria-label="Scail LP Builder, semua brand"><ScailLogo /><span>LP Builder</span></Link>
        <nav className="shell-navigation" aria-label="Navigasi utama">{navigation}</nav>
        <Account name={name} />
      </aside>
      <header className="mobile-header">
        <Link href="/app" aria-label="Scail LP Builder, semua brand"><ScailLogo /></Link>
        <div className="flex items-center gap-2"><ThemeSwitch />
          <button ref={menuButton} className="mobile-menu-button" type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setMenuPath(pathname)}><Menu size={18} /> Menu</button>
        </div>
      </header>
      <Dialog open={open} onOpenChange={(value) => setMenuPath(value ? pathname : null)}>
        <DialogContent className="mobile-navigation-dialog" onCloseAutoFocus={(event) => { event.preventDefault(); menuButton.current?.focus(); }}>
          <DialogTitle>Menu Scail</DialogTitle>
          <DialogDescription>Pilih brand atau kelola akun.</DialogDescription>
          <nav className="shell-navigation" aria-label="Navigasi utama seluler" onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setMenuPath(null);
          }}>{navigation}</nav>
          <div onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setMenuPath(null); }}><Account name={name} /></div>
        </DialogContent>
      </Dialog>
      <main id="main-content" tabIndex={-1} className="app-main">{children}</main>
    </div>
  );
}
