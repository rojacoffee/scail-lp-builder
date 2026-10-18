"use client";
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, KeyRound, Layers2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScailLogo } from "@/components/scail-logo";
import { ThemeSwitch } from "@/components/theme-switch";
import { LogoutButton } from "@/components/logout-button";

export function DashboardShell({ navigation, name, children }: { navigation: ReactNode; name: string; children: ReactNode }) {
  const pathname = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const open = menuPath === pathname;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Lewati navigasi</a>
      <header className="workspace-topbar">
        <div className="workspace-topbar-inner">
          <Link href="/app" className="shell-brand" aria-label="Scail LP Builder, semua brand"><ScailLogo /><span>LP Builder</span></Link>
          <button className="workspace-trigger" type="button" aria-expanded={open} aria-haspopup="dialog" onClick={(event) => { menuButton.current = event.currentTarget; setMenuPath(pathname); }}>
            <Layers2 size={17} /><span>Workspace</span><ChevronDown size={14} />
          </button>
          <div className="topbar-account"><ThemeSwitch />
            <button type="button" className="account-trigger" aria-label={`Menu akun ${name}`} aria-haspopup="dialog" aria-expanded={open} onClick={(event) => { menuButton.current = event.currentTarget; setMenuPath(pathname); }}>
              <span className="account-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><span className="account-name">{name}</span><ChevronDown size={14} />
            </button>
          </div>
        </div>
      </header>
      <Dialog open={open} onOpenChange={(value) => setMenuPath(value ? pathname : null)}>
        <DialogContent className="workspace-dialog" onCloseAutoFocus={(event) => { event.preventDefault(); menuButton.current?.focus(); }}>
          <DialogTitle>Workspace Scail</DialogTitle>
          <DialogDescription>Pilih brand atau kelola akun.</DialogDescription>
          <nav className="shell-navigation" aria-label="Navigasi workspace" onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setMenuPath(null);
          }}>{navigation}</nav>
          <div className="workspace-dialog-account">
            <div className="flex min-w-0 items-center gap-3"><span className="account-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><span className="truncate text-sm font-medium">{name}</span></div>
            <Link href="/app/akun/password" className="account-link" onClick={() => setMenuPath(null)}><KeyRound size={16} />Ganti password</Link>
            <LogoutButton />
            <div className="mt-2 flex items-center justify-between gap-3 border-t pt-4"><span className="text-xs text-muted-foreground">Tampilan</span><ThemeSwitch /></div>
          </div>
        </DialogContent>
      </Dialog>
      <main id="main-content" tabIndex={-1} className="app-main">{children}</main>
      <footer className="workspace-footer"><span>Scail LP Builder</span><span>Ruang kerja brand kamu.</span></footer>
    </div>
  );
}
