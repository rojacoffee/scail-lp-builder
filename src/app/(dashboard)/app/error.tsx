"use client";
import { Button } from "@/components/ui/button";

export default function ErrorView() {
  return (
    <div className="page-body">
      <section className="rounded-xl border bg-card p-8" role="alert">
        <h1 className="text-xl font-semibold">Halaman belum bisa dimuat</h1>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">Coba muat ulang. Kalau masih gagal, hubungi admin tim Scail.</p>
        <Button className="mt-5" onClick={() => window.location.reload()}>Coba lagi</Button>
      </section>
    </div>
  );
}
