"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { savePlaybookAction } from "@/app/actions/optimizer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const EXAMPLE =
  "Contoh: Iklan Meta objective Web Conversion dengan event AddToWishlist. LP mengarahkan ke Shopee (tanpa CPAS), jadi pembelian terjadi di Shopee dan tidak dilacak di LP. Patokan: cost per wishlist murah dan ROAS blended aman. Halaman berbasis banner gambar, tombol utama Pesan via Shopee.";

export function PlaybookForm({ brandId, initial }: { brandId: string; initial: string }) {
  const [value, setValue] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await savePlaybookAction(brandId, value);
          if (res.error) toast.error(res.error);
          else if (res.ok) toast.success(res.ok);
        });
      }}
    >
      <Textarea value={value} onChange={(e) => setValue(e.target.value)} rows={6} maxLength={3000} placeholder={EXAMPLE} aria-label="Strategi brand" />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{value.length}/3000</span>
        <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan strategi"}</Button>
      </div>
    </form>
  );
}
