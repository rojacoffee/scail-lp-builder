"use client";

import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { clearAllBackups } from "@/lib/client/draft-backup";

/** Logout that also wipes local draft backups, so the next account on this browser cannot read them. */
export function LogoutButton() {
  return (
    <form action={logoutAction} onSubmit={clearAllBackups}>
      <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
        <LogOut className="size-4" /> Keluar
      </button>
    </form>
  );
}
