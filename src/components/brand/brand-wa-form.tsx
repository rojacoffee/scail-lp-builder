"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateBrandWaAction } from "@/app/actions/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function BrandWaForm({ brandId, initial }: { brandId: string; initial: string }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const res = await updateBrandWaAction(brandId, value);
          if (res.error) setError(res.error);
          else if (res.ok) toast.success(res.ok);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="brand-wa">Nomor WhatsApp</Label>
        <Input id="brand-wa" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0812xxxxxxx" inputMode="tel" className="max-w-xs" />
        <p className="text-xs text-muted-foreground">Format 08… atau 62… keduanya bisa.</p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan"}</Button>
    </form>
  );
}
