"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveScalevKeyAction } from "@/app/actions/scalev";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ScalevKeyForm({ brandId, hint }: { brandId: string; hint: string | null }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (key: string) =>
    start(async () => {
      setError("");
      const res = await saveScalevKeyAction(brandId, key);
      if (res.error) setError(res.error);
      else if (res.ok) {
        toast.success(res.ok);
        setValue("");
      }
    });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
    >
      {hint ? (
        <p className="text-sm text-ink">
          Terhubung dengan key <code className="font-mono text-xs">{hint}</code>.
        </p>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="scalev-key">{hint ? "Ganti API key" : "API key Scalev"}</Label>
        <Input
          id="scalev-key"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="rk_…"
          className="max-w-md font-mono"
        />
        <p className="text-xs text-muted-foreground">
          Di Scalev: Settings → Developers → API Keys → buat <b>Restricted key</b> dengan scope <code className="font-mono">page:*</code>,{" "}
          <code className="font-mono">store:list</code>, <code className="font-mono">product:list</code>, <code className="font-mono">product:read</code>,{" "}
          <code className="font-mono">bundle:list</code>, <code className="font-mono">bundle:read</code>, <code className="font-mono">fb_pixel:list</code>,{" "}
          <code className="font-mono">tiktok_pixel:list</code>. Key disimpan terenkripsi dan tidak pernah ditampilkan lagi.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending || !value.trim()}>
          {pending ? "Mengecek…" : "Simpan & tes"}
        </Button>
        {hint ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => confirm("Putuskan koneksi Scalev untuk brand ini?") && save("")}>
            Putuskan
          </Button>
        ) : null}
      </div>
    </form>
  );
}
