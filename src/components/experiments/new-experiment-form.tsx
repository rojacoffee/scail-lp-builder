"use client";

import { useActionState, useState } from "react";
import { createExperimentAction, type ExpState } from "@/app/actions/experiments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type P = { id: string; title: string; slug: string; live: boolean };

export function NewExperimentForm({ brandId, pages, goalsByPage }: { brandId: string; pages: P[]; goalsByPage: Record<string, { value: string; label: string }[]> }) {
  const [state, action, pending] = useActionState<ExpState, FormData>(createExperimentAction, undefined);
  const [control, setControl] = useState(pages.find((p) => p.live)?.id ?? "");
  const goals = goalsByPage[control] ?? [{ value: "cta", label: "Klik tombol apa saja (CTA)" }];
  if (pages.length < 2) return <p className="text-sm text-muted-foreground">Butuh minimal dua halaman. Duplikat halaman yang mau diuji dulu.</p>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="brandId" value={brandId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="exp-name">Nama test</Label>
          <Input id="exp-name" name="name" placeholder="Banner baru vs lama" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="exp-control">Halaman A (link iklan tetap pakai alamat ini)</Label>
          <select id="exp-control" name="controlPageId" value={control} onChange={(e) => setControl(e.target.value)} className="h-9 w-full rounded-md border bg-card px-3 text-sm">
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} (/{p.slug}){p.live ? "" : " · belum live"}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Varian yang diuji (B, C, D)</legend>
        <div className="flex flex-wrap gap-2">
          {pages
            .filter((p) => p.id !== control)
            .map((p) => (
              <label key={p.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                <input type="checkbox" name="variantPageIds" value={p.id} />
                {p.title} <span className="text-xs text-muted-foreground">/{p.slug}{p.live ? "" : " · belum live"}</span>
              </label>
            ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="exp-goal">Goal (yang dihitung sebagai konversi)</Label>
          <select id="exp-goal" name="goal" className="h-9 w-full rounded-md border bg-card px-3 text-sm">
            {goals.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="exp-mode">Pembagian traffic</Label>
          <select id="exp-mode" name="mode" defaultValue="SMART" className="h-9 w-full rounded-md border bg-card px-3 text-sm">
            <option value="SMART">Smart Split (rata dulu, lalu condong ke yang menang)</option>
            <option value="FIXED">Bobot tetap (atur sendiri, mis. 50/50)</option>
          </select>
        </div>
      </div>
      {state?.error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Membuat…" : "Buat test"}</Button>
    </form>
  );
}
