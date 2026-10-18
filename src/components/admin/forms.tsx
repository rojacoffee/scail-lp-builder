"use client";

import { useActionState, useState, useTransition } from "react";
import {
  createBrandAction,
  createOperatorAction,
  resetPasswordAction,
  setBrandActiveAction,
  setOperatorBrandAction,
  setUserActiveAction,
  updateBrandAction,
  type AdminState,
} from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CredentialsBox } from "./credentials-box";

function Feedback({ state, loginUrl }: { state: AdminState; loginUrl: string }) {
  if (!state) return null;
  return (
    <div className="space-y-3">
      {state.error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p> : null}
      {state.ok && !state.credentials ? <p className="rounded-md bg-success/10 px-3 py-2 text-sm text-ink">{state.ok}</p> : null}
      {state.credentials ? <CredentialsBox {...state.credentials} loginUrl={loginUrl} /> : null}
    </div>
  );
}

export function CreateBrandForm({ loginUrl, rootDomain }: { loginUrl: string; rootDomain: string }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(createBrandAction, undefined);
  const [slug, setSlug] = useState("");
  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Nama brand</Label>
          <Input
            id="name"
            name="name"
            placeholder="Niera Studio"
            required
            onChange={(e) => {
              if (!slug || slug === e.target.dataset.prev) {
                const next = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
                setSlug(next);
                e.target.dataset.prev = next;
              }
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="slug">Subdomain</Label>
          <div className="flex items-center rounded-md border focus-within:ring-2 focus-within:ring-ring/50">
            <input id="slug" name="slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} required className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none" placeholder="niera" />
            <span className="pr-3 text-sm text-muted-foreground">.{rootDomain}</span>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultWa">Nomor WA default (opsional)</Label>
          <Input id="defaultWa" name="defaultWa" placeholder="0812xxxxxxx" inputMode="tel" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="username">Username akun brand</Label>
          <Input id="username" name="username" placeholder="niera" autoCapitalize="none" spellCheck={false} required />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Satu brand mendapat satu akun. Password sementara dibuat otomatis dan wajib diganti saat login pertama.</p>
      <Feedback state={state} loginUrl={loginUrl} />
      <Button type="submit" disabled={pending}>{pending ? "Membuat…" : "Buat brand & akun"}</Button>
    </form>
  );
}

export function UpdateBrandForm({ brand }: { brand: { id: string; name: string; defaultWaNumber: string | null } }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(updateBrandAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="brandId" value={brand.id} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Nama brand</Label>
          <Input id="name" name="name" defaultValue={brand.name} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultWa">Nomor WA default</Label>
          <Input id="defaultWa" name="defaultWa" defaultValue={brand.defaultWaNumber ?? ""} inputMode="tel" />
        </div>
      </div>
      <Feedback state={state} loginUrl="" />
      <Button type="submit" disabled={pending} variant="outline">{pending ? "Menyimpan…" : "Simpan"}</Button>
    </form>
  );
}

export function ResetPasswordButton({ userId, loginUrl, label = "Reset password" }: { userId: string; loginUrl: string; label?: string }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(resetPasswordAction, undefined);
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        if (!confirm("Reset password akun ini? Sesi login yang aktif akan dikeluarkan.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>{pending ? "Mereset…" : label}</Button>
      <Feedback state={state} loginUrl={loginUrl} />
    </form>
  );
}

export function ActiveSwitch({ id, active, kind }: { id: string; active: boolean; kind: "brand" | "user" }) {
  const [pending, start] = useTransition();
  return (
    <Switch
      checked={active}
      disabled={pending}
      onCheckedChange={(next) =>
        start(async () => {
          if (!next && !confirm(kind === "brand" ? "Nonaktifkan brand? Semua halamannya jadi tidak bisa diakses dan akunnya tidak bisa login." : "Nonaktifkan akun ini?")) return;
          if (kind === "brand") await setBrandActiveAction(id, next);
          else await setUserActiveAction(id, next);
        })
      }
    />
  );
}

export function OperatorBrandToggle({ userId, brandId, assigned, label }: { userId: string; brandId: string; assigned: boolean; label: string }) {
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
      <input
        type="checkbox"
        checked={assigned}
        disabled={pending}
        onChange={(e) => start(() => setOperatorBrandAction(userId, brandId, e.target.checked))}
      />
      {label}
    </label>
  );
}

export function CreateOperatorForm({ loginUrl }: { loginUrl: string }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(createOperatorAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="op-name">Nama</Label>
          <Input id="op-name" name="name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="op-username">Username</Label>
          <Input id="op-username" name="username" autoCapitalize="none" spellCheck={false} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="op-role">Peran</Label>
          <select id="op-role" name="role" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm">
            <option value="OPERATOR">Operator (brand yang di-assign)</option>
            <option value="SUPER_ADMIN">Super Admin (semua brand)</option>
          </select>
        </div>
      </div>
      <Feedback state={state} loginUrl={loginUrl} />
      <Button type="submit" disabled={pending}>{pending ? "Membuat…" : "Buat akun"}</Button>
    </form>
  );
}
