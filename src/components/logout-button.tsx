"use client";

import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { clearAllBackups } from "@/lib/client/draft-backup";

/** Logout that also wipes local draft backups, so the next account on this browser cannot read them. */
export function LogoutButton() {
  return (
    <form action={logoutAction} onSubmit={clearAllBackups}>
      <button className="account-link w-full">
        <LogOut className="size-4" /> Keluar
      </button>
    </form>
  );
}
