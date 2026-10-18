"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Check, CircleAlert, FileText, LayoutGrid, Link2, Megaphone, NotebookPen } from "lucide-react";
import { createPageAction, type PageFormState } from "@/app/actions/pages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type T = { id: string; name: string; description: string; objective: string };

const GOALS: { objective: string; templateName: string | null; title: string; desc: string; icon: React.ReactNode; event: string }[] = [
  { objective: "BIO", templateName: "Bio IG", title: "Link bio Instagram", desc: "Kumpulan tombol ke toko, WhatsApp, dan sosmed.", icon: <Link2 className="size-5" />, event: "ViewContent" },
  { objective: "CATALOG", templateName: "Katalog Produk", title: "Katalog produk", desc: "Banyak produk dengan harga dan tombol beli masing-masing.", icon: <LayoutGrid className="size-5" />, event: "AddToWishlist" },
  { objective: "SALES", templateName: "Sales Page Promo", title: "Sales page promo", desc: "Satu promo dijual lewat banner bergantian dengan tombol beli.", icon: <Megaphone className="size-5" />, event: "AddToCart" },
  { objective: "LEAD", templateName: "Form Lead", title: "Kumpulkan lead", desc: "Pengunjung isi nama dan WA, masuk ke inbox Lead.", icon: <NotebookPen className="size-5" />, event: "" },
  { objective: "BLANK", templateName: null, title: "Halaman kosong", desc: "Susun block sendiri dari nol.", icon: <FileText className="size-5" />, event: "" },
];

const EVENTS = [
  { value: "AddToWishlist", label: "AddToWishlist (umum untuk tombol ke marketplace)" },
  { value: "AddToCart", label: "AddToCart" },
  { value: "InitiateCheckout", label: "InitiateCheckout" },
  { value: "ViewContent", label: "ViewContent" },
  { value: "", label: "Tidak ada" },
];

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export function NewPageWizard({
  brandId,
  baseUrl,
  defaultWa,
  pixels,
  trackingUrl,
  templates,
}: {
  brandId: string;
  baseUrl: string;
  defaultWa: string | null;
  pixels: { meta: number; tiktok: number; ga4: boolean };
  trackingUrl: string;
  templates: T[];
}) {
  const [state, action, pending] = useActionState<PageFormState, FormData>(createPageAction, undefined);
  const [step, setStep] = useState(1);
  const [goalIdx, setGoalIdx] = useState(0);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [mainUrl, setMainUrl] = useState("");
  const [wa, setWa] = useState("");
  const [event, setEvent] = useState(GOALS[0].event);
  const goal = GOALS[goalIdx];
  const template = goal.templateName ? templates.find((t) => t.name === goal.templateName) : null;
  const usesStore = goal.objective !== "LEAD" && goal.objective !== "BLANK";
  const urlOk = !mainUrl || /^https?:\/\/\S+$/.test(mainUrl);
  const hasPixel = pixels.meta + pixels.tiktok > 0;

  const steps = ["Tujuan", "Isi cepat", "Cek & buat"];

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="brandId" value={brandId} />
      <input type="hidden" name="templateId" value={template?.id ?? ""} />
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="mainUrl" value={usesStore ? mainUrl : ""} />
      <input type="hidden" name="waNumber" value={wa} />
      <input type="hidden" name="defaultEvent" value={usesStore ? event : ""} />

      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Langkah">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span
              className={cn(
                "grid size-6 place-items-center rounded-full text-xs font-semibold",
                step > i + 1 ? "bg-success/15 text-success" : step === i + 1 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
              aria-current={step === i + 1 ? "step" : undefined}
            >
              {step > i + 1 ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={step === i + 1 ? "font-medium text-ink" : "text-muted-foreground"}>{s}</span>
            {i < steps.length - 1 ? <span className="mx-1 h-px w-6 bg-border" aria-hidden="true" /> : null}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <div className="space-y-4">
          <p className="text-sm text-ink">Halaman ini untuk apa?</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Tujuan halaman">
            {GOALS.map((g, i) => (
              <button
                type="button"
                key={g.objective}
                role="radio"
                aria-checked={goalIdx === i}
                onClick={() => {
                  setGoalIdx(i);
                  setEvent(g.event);
                }}
                className={cn("rounded-xl border bg-card p-4 text-left transition-shadow hover:shadow-sm", goalIdx === i ? "border-brand ring-2 ring-brand/30" : "")}
              >
                <div className="mb-3 grid size-9 place-items-center rounded-lg bg-brand-muted text-accent-foreground">{g.icon}</div>
                <div className="font-medium text-ink">{g.title}</div>
                <div className="mt-1 text-sm text-muted-foreground">{g.desc}</div>
              </button>
            ))}
          </div>
          <Button type="button" onClick={() => setStep(2)}>
            Lanjut
          </Button>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="max-w-2xl space-y-4 rounded-xl border bg-card p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="w-title">Nama halaman</Label>
              <Input
                id="w-title"
                value={title}
                autoFocus
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
                placeholder="Promo Oktober"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="w-slug">Link halaman</Label>
              <div className="flex items-center rounded-md border focus-within:ring-2 focus-within:ring-ring/50">
                <span className="max-w-40 truncate pl-3 text-sm text-muted-foreground">{baseUrl.replace(/^https?:\/\//, "")}</span>
                <input
                  id="w-slug"
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value.toLowerCase());
                  }}
                  className="h-9 min-w-0 flex-1 bg-transparent pr-3 text-sm outline-none"
                  placeholder="promo-oktober"
                />
              </div>
            </div>
          </div>
          {usesStore ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="w-url">Link toko utama (opsional)</Label>
                <Input id="w-url" value={mainUrl} onChange={(e) => setMainUrl(e.target.value.trim())} placeholder="https://shopee.co.id/nama-toko" inputMode="url" />
                <p className="text-xs text-muted-foreground">Dipasang ke tombol beli yang masih kosong. Tombol Tokopedia/TikTok tetap diisi sendiri di editor.</p>
                {!urlOk ? <p className="text-xs text-destructive">Link harus diawali https://</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="w-event">Event Pixel untuk tombol beli</Label>
                <select id="w-event" value={event} onChange={(e) => setEvent(e.target.value)} className="h-9 w-full rounded-md border bg-card px-3 text-sm">
                  {EVENTS.map((ev) => (
                    <option key={ev.value} value={ev.value}>
                      {ev.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}
          {!defaultWa ? (
            <div className="space-y-2">
              <Label htmlFor="w-wa">Nomor WhatsApp untuk halaman ini (opsional)</Label>
              <Input id="w-wa" value={wa} onChange={(e) => setWa(e.target.value)} placeholder="0812xxxxxxx" inputMode="tel" />
              <p className="text-xs text-muted-foreground">Dipasang ke tombol chat WA dan form lead di halaman ini. Nomor default brand diatur admin Scail.</p>
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setStep(1)}>
              Kembali
            </Button>
            <Button type="button" onClick={() => setStep(3)} disabled={title.trim().length < 2 || !urlOk}>
              Lanjut
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="max-w-2xl space-y-4 rounded-xl border bg-card p-5">
          <ul className="space-y-3 text-sm">
            <li className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-success" />
              <span>
                <span className="font-medium text-ink">{title}</span> di <span className="font-mono">{baseUrl.replace(/^https?:\/\//, "")}{slug}</span>, mulai dari{" "}
                {goal.templateName ? `template ${goal.templateName}` : "halaman kosong"}.
              </span>
            </li>
            <li className="flex gap-2">
              {hasPixel ? <Check className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />}
              <span>
                {hasPixel
                  ? `Pixel terpasang: ${pixels.meta} Meta${pixels.tiktok ? `, ${pixels.tiktok} TikTok` : ""}${pixels.ga4 ? ", GA4" : ""}.`
                  : "Belum ada Pixel. Event klik tidak terkirim ke Meta/TikTok sampai Pixel diisi."}{" "}
                <Link href={trackingUrl} className="underline" target="_blank">
                  {hasPixel ? "Lihat" : "Isi Pixel"}
                </Link>
              </span>
            </li>
            {usesStore ? (
              <li className="flex gap-2">
                {mainUrl ? <Check className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />}
                <span>{mainUrl ? "Tombol beli sudah terhubung ke toko utama." : "Link toko belum diisi. Isi di editor sebelum publish."}</span>
              </li>
            ) : null}
            <li className="flex gap-2 text-muted-foreground">
              <span className="mt-0.5 size-4 shrink-0 text-center">→</span>
              <span>Di editor: ganti gambar, cek tiap tombol, lalu klik Publish. Halaman belum terlihat publik sebelum dipublish.</span>
            </li>
          </ul>
          {state?.error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p> : null}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setStep(2)}>
              Kembali
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Membuat…" : "Buat & buka editor"}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
