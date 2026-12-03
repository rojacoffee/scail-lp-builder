"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useGetPuck } from "@puckeditor/core";
import { Loader2, Send, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { pushToScalevAction, scalevCatalogAction, type PushInput, type ScalevCatalog } from "@/app/actions/scalev";
import type { PageData } from "@/blocks/render";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const rp = (n: number | null) => (n == null ? "" : "Rp" + Math.round(n).toLocaleString("id-ID"));
const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const selectCls = "h-9 w-full rounded-md border bg-background px-2 text-sm";

function CompareInput({ value, onChange, label }: { value: number | undefined; onChange: (v: number | undefined) => void; label: string }) {
  return (
    <label className="ml-7 flex items-center gap-2 pb-1 text-xs text-muted-foreground">
      Harga coret
      <Input
        inputMode="numeric"
        aria-label={`Harga coret ${label}`}
        value={value ? String(value) : ""}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ""));
          onChange(n > 0 ? n : undefined);
        }}
        placeholder="kosong = tanpa coret"
        className="h-7 w-36 font-mono text-xs"
      />
    </label>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={checked} onChange={onChange} />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

/** Push the current editor content to a Scalev HTML page, with Scalev's order form under it. */
export function ScalevPushButton({ pageId, pageSlug, brandSlug }: { pageId: string; pageSlug: string; brandSlug: string }) {
  const getPuck = useGetPuck();
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<ScalevCatalog | null>(null);
  const [form, setForm] = useState<PushInput | null>(null);
  const [noKey, setNoKey] = useState(false);
  const [result, setResult] = useState<{ created: boolean; published: boolean; slug: string; warnings: string[] } | null>(null);
  const [loading, startLoad] = useTransition();
  const [sending, startSend] = useTransition();

  const load = (storeId?: number | null) =>
    startLoad(async () => {
      const res = await scalevCatalogAction(pageId, storeId);
      if ("error" in res) {
        if (res.noKey) {
          setNoKey(true);
          setOpen(true);
        } else toast.error(res.error);
        return;
      }
      setNoKey(false);
      setCat(res);
      const s = res.saved;
      setForm((prev) => ({
        slug: prev?.slug ?? s.slug ?? pageSlug,
        storeId: res.storeId,
        variantIds: storeId !== undefined && prev ? [] : (s.variantIds ?? []),
        bundleIds: storeId !== undefined && prev ? [] : (s.bundleIds ?? []),
        fbPixelIds: prev?.fbPixelIds ?? s.fbPixelIds ?? [],
        tiktokPixelIds: prev?.tiktokPixelIds ?? s.tiktokPixelIds ?? [],
        afterSubmit: prev?.afterSubmit ?? s.afterSubmit ?? "success_page",
        submitEvent: (prev?.submitEvent ?? s.submitEvent ?? "InitiateCheckout") as PushInput["submitEvent"],
        form: prev?.form ?? s.form ?? { title: "Form Pemesanan", buttonText: "Pesan Sekarang", accent: "#16a34a", askEmail: false },
        waToOrder: prev?.waToOrder ?? s.waToOrder ?? true,
        publish: prev?.publish ?? true,
      }));
      setResult(null);
      setOpen(true);
    });

  const send = () =>
    form &&
    startSend(async () => {
      const res = await pushToScalevAction(pageId, getPuck().appState.data as unknown as PageData, form);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      setResult(res);
      setCat((c) => (c ? { ...c, saved: { ...c.saved, pageId: res.scalevPageId, slug: res.slug, storeId: form.storeId ?? c.saved.storeId } } : c));
      toast.success(res.published ? "Terkirim dan live di Scalev" : "Terkirim ke Scalev sebagai draft");
    });

  const set = <K extends keyof PushInput>(k: K, v: PushInput[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setCompare = (k: string, n: number | undefined) =>
    setForm((f) => {
      if (!f) return f;
      const compare = { ...(f.form.compare ?? {}) };
      if (n) compare[k] = n;
      else delete compare[k];
      return { ...f, form: { ...f.form, compare } };
    });
  const withForm = !!form && form.variantIds.length + form.bundleIds.length > 0;
  const sent = !!cat?.saved.pageId;

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => load()} disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} <span className="hidden lg:inline">Scalev</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Kirim ke Scalev</DialogTitle>
            <DialogDescription>
              Isi editor sekarang dikirim ke halaman HTML di Scalev. Form order, ongkir, dan pembayaran diurus Scalev, order masuk ke dashboard Scalev.
              {sent ? " Halaman ini sudah pernah dikirim; kiriman baru jadi versi baru di halaman yang sama." : ""}
            </DialogDescription>
          </DialogHeader>

          {noKey ? (
            <p className="text-sm">
              Brand ini belum terhubung ke Scalev.{" "}
              <Link href={`/app/b/${brandSlug}/settings#scalev`} className="font-medium underline">
                Isi API key di Pengaturan brand
              </Link>
              .
            </p>
          ) : cat && form ? (
            <div className="space-y-5">
              {cat.notes.length ? (
                <ul className="space-y-1 rounded-md bg-warning/10 px-3 py-2 text-sm">
                  {cat.notes.map((n) => (
                    <li key={n} className="flex gap-2">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" /> {n}
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sc-slug">Slug di Scalev</Label>
                  <Input id="sc-slug" value={form.slug} onChange={(e) => set("slug", e.target.value)} className="font-mono" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sc-store">Toko</Label>
                  <select
                    id="sc-store"
                    className={selectCls}
                    value={form.storeId ?? ""}
                    disabled={!!cat.saved.storeId || loading}
                    onChange={(e) => load(Number(e.target.value) || null)}
                  >
                    {cat.stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {cat.saved.storeId ? <p className="text-xs text-muted-foreground">Toko halaman Scalev tidak bisa diganti setelah dibuat.</p> : null}
                </div>
              </div>

              <section className="space-y-1.5">
                <h3 className="text-sm font-medium text-ink">Produk di form order</h3>
                <p className="text-xs text-muted-foreground">
                  Kosongkan semua kalau halaman ini tanpa form (cuma halaman jualan). Harga coret cuma tampilan; yang ditagih tetap harga Scalev.
                </p>
                <div className="max-h-56 overflow-y-auto rounded-md border p-1.5">
                  {cat.products.length + cat.bundles.length === 0 ? <p className="p-2 text-sm text-muted-foreground">Belum ada produk di toko ini.</p> : null}
                  {cat.products.map((p) =>
                    p.variants.map((v) => (
                      <div key={`v${v.id}`}>
                        <Check checked={form.variantIds.includes(v.id)} onChange={() => set("variantIds", toggle(form.variantIds, v.id))}>
                          {p.variants.length > 1 || v.name !== p.name ? v.name : p.name} <span className="text-muted-foreground">{rp(v.price)}</span>
                          {!p.visible ? <span className="text-xs text-muted-foreground"> (disembunyikan)</span> : null}
                        </Check>
                        {form.variantIds.includes(v.id) ? <CompareInput label={v.name} value={form.form.compare?.[`v${v.id}`]} onChange={(n) => setCompare(`v${v.id}`, n)} /> : null}
                      </div>
                    )),
                  )}
                  {cat.bundles.map((b) =>
                    b.options.map((o) => (
                      <div key={`b${o.id}`}>
                        <Check checked={form.bundleIds.includes(o.id)} onChange={() => set("bundleIds", toggle(form.bundleIds, o.id))}>
                          {b.name}
                          {o.name && o.name !== b.name ? ` - ${o.name}` : ""} <span className="text-muted-foreground">{rp(o.price)}</span>
                          <span className="text-xs text-muted-foreground"> (bundle)</span>
                        </Check>
                        {form.bundleIds.includes(o.id) ? <CompareInput label={b.name} value={form.form.compare?.[`b${o.id}`]} onChange={(n) => setCompare(`b${o.id}`, n)} /> : null}
                      </div>
                    )),
                  )}
                </div>
              </section>

              {withForm ? (
                <section className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="sc-title">Judul form</Label>
                    <Input id="sc-title" value={form.form.title} onChange={(e) => set("form", { ...form.form, title: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sc-btn">Teks tombol</Label>
                    <Input id="sc-btn" value={form.form.buttonText} onChange={(e) => set("form", { ...form.form, buttonText: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sc-color">Warna tombol</Label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        aria-label="Pilih warna tombol"
                        value={/^#[0-9a-f]{6}$/i.test(form.form.accent) ? form.form.accent : "#16a34a"}
                        onChange={(e) => set("form", { ...form.form, accent: e.target.value })}
                        className="h-9 w-12 rounded border"
                      />
                      <Input id="sc-color" value={form.form.accent} onChange={(e) => set("form", { ...form.form, accent: e.target.value })} className="font-mono" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sc-after">Setelah order dibuat</Label>
                    <select id="sc-after" className={selectCls} value={form.afterSubmit} onChange={(e) => set("afterSubmit", e.target.value as PushInput["afterSubmit"])}>
                      <option value="success_page">Halaman instruksi bayar Scalev</option>
                      <option value="direct_to_whatsapp">Lanjut chat WhatsApp CS (rotator Scalev)</option>
                      <option value="order_page">Halaman detail pesanan</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sc-couriers">Kurir yang boleh dipilih</Label>
                    <Input
                      id="sc-couriers"
                      value={(form.form.couriers ?? []).join(", ")}
                      onChange={(e) => set("form", { ...form.form, couriers: e.target.value.split(/[,\s]+/).filter(Boolean) })}
                      placeholder="kosong = semua kurir toko, contoh: jne"
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sc-promo">Kode diskon ongkir (dari Scalev)</Label>
                    <Input
                      id="sc-promo"
                      value={form.form.shipPromo?.code ?? ""}
                      onChange={(e) =>
                        set("form", {
                          ...form.form,
                          shipPromo: e.target.value.trim()
                            ? { code: e.target.value.toUpperCase(), max: form.form.shipPromo?.max ?? 20000, javaOnly: form.form.shipPromo?.javaOnly ?? true, codFullOnly: form.form.shipPromo?.codFullOnly ?? true }
                            : null,
                        })
                      }
                      placeholder="kosong = tanpa promo ongkir"
                      className="font-mono"
                    />
                  </div>
                  {form.form.shipPromo ? (
                    <div className="space-y-1 rounded-md border p-2 sm:col-span-2">
                      <label className="flex items-center gap-2 text-sm">
                        Potongan maksimal (harus sama dengan setelan kode di Scalev)
                        <Input
                          inputMode="numeric"
                          aria-label="Potongan ongkir maksimal"
                          value={form.form.shipPromo.max ? String(form.form.shipPromo.max) : ""}
                          onChange={(e) => set("form", { ...form.form, shipPromo: { ...form.form.shipPromo!, max: Number(e.target.value.replace(/\D/g, "")) || 0 } })}
                          className="h-8 w-32 font-mono"
                        />
                      </label>
                      <Check
                        checked={form.form.shipPromo.javaOnly}
                        onChange={() => set("form", { ...form.form, shipPromo: { ...form.form.shipPromo!, javaOnly: !form.form.shipPromo!.javaOnly } })}
                      >
                        Hanya alamat di provinsi Pulau Jawa (Banten, DKI, Jabar, Jateng, DIY, Jatim)
                      </Check>
                      <Check
                        checked={form.form.shipPromo.codFullOnly}
                        onChange={() => set("form", { ...form.form, shipPromo: { ...form.form.shipPromo!, codFullOnly: !form.form.shipPromo!.codFullOnly } })}
                      >
                        COD hanya dapat promo kalau ongkirnya tidak lebih dari potongan maksimal (lebih dari itu bayar penuh)
                      </Check>
                    </div>
                  ) : null}
                  <div className="space-y-1 sm:col-span-2">
                    <Check checked={form.waToOrder} onChange={() => set("waToOrder", !form.waToOrder)}>
                      Tombol WhatsApp di halaman diarahkan ke form order
                    </Check>
                    <Check checked={form.form.askEmail} onChange={() => set("form", { ...form.form, askEmail: !form.form.askEmail })}>
                      Minta email pembeli (opsional untuk pembeli)
                    </Check>
                  </div>
                </section>
              ) : null}

              <section className="space-y-1.5">
                <h3 className="text-sm font-medium text-ink">Pixel (dari Scalev)</h3>
                {cat.fbPixels.length + cat.tiktokPixels.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Belum ada pixel di Scalev. Tambahkan di Scalev (Settings → Pixel), lalu buka dialog ini lagi.</p>
                ) : (
                  <div className="rounded-md border p-1.5">
                    {cat.fbPixels.map((p) => (
                      <Check key={`f${p.id}`} checked={form.fbPixelIds.includes(p.id)} onChange={() => set("fbPixelIds", toggle(form.fbPixelIds, p.id))}>
                        Meta: {p.name} <span className="font-mono text-xs text-muted-foreground">{p.pixelId}</span>
                        {p.capi ? <span className="text-xs text-muted-foreground"> · CAPI</span> : null}
                      </Check>
                    ))}
                    {cat.tiktokPixels.map((p) => (
                      <Check key={`t${p.id}`} checked={form.tiktokPixelIds.includes(p.id)} onChange={() => set("tiktokPixelIds", toggle(form.tiktokPixelIds, p.id))}>
                        TikTok: {p.name} <span className="font-mono text-xs text-muted-foreground">{p.pixelId}</span>
                      </Check>
                    ))}
                  </div>
                )}
                {withForm && form.fbPixelIds.length + form.tiktokPixelIds.length > 0 ? (
                  <div className="flex items-center gap-2 pt-1">
                    <Label htmlFor="sc-ev" className="shrink-0">
                      Event saat order dibuat
                    </Label>
                    <select id="sc-ev" className={selectCls} value={form.submitEvent} onChange={(e) => set("submitEvent", e.target.value as PushInput["submitEvent"])}>
                      <option value="InitiateCheckout">InitiateCheckout</option>
                      <option value="Purchase">Purchase</option>
                      <option value="Lead">Lead</option>
                      <option value="">Tidak ada</option>
                    </select>
                  </div>
                ) : null}
                <p className="text-xs text-muted-foreground">Saat halaman dibuka: PageView + ViewContent. Purchase dari pembayaran lunas tetap mengikuti aturan toko di Scalev.</p>
              </section>

              <Check checked={form.publish} onChange={() => set("publish", !form.publish)}>
                Langsung publish (kalau tidak, versi baru disimpan sebagai draft di Scalev)
              </Check>

              {result ? (
                <div className="space-y-1.5 rounded-md bg-success/10 px-3 py-2 text-sm">
                  <p>
                    {result.created ? "Halaman baru dibuat" : "Versi baru terkirim"} di Scalev dengan slug <code className="font-mono">{result.slug}</code>,{" "}
                    {result.published ? "sudah live" : "masih draft"}. Buka dari dashboard Scalev → Pages untuk lihat link-nya.
                  </p>
                  {result.warnings.map((w) => (
                    <p key={w} className="flex gap-2 text-ink">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" /> {w}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {!noKey ? (
            <DialogFooter>
              <Button onClick={send} disabled={sending || !form}>
                {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {sent ? "Kirim versi baru" : "Kirim ke Scalev"}
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
