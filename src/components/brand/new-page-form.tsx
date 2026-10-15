"use client";

import { useActionState, useState } from "react";
import { FileText, LayoutGrid, Link2, Megaphone } from "lucide-react";
import { createPageAction, type PageFormState } from "@/app/actions/pages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type T = { id: string; name: string; description: string; objective: string };

const ICONS: Record<string, React.ReactNode> = {
  BIO: <Link2 className="size-5" />,
  CATALOG: <LayoutGrid className="size-5" />,
  SALES: <Megaphone className="size-5" />,
};

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export function NewPageForm({ brandId, brandSlug, templates }: { brandId: string; brandSlug: string; templates: T[] }) {
  const [state, action, pending] = useActionState<PageFormState, FormData>(createPageAction, undefined);
  const [templateId, setTemplateId] = useState<string>(templates[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  const options: (T & { icon: React.ReactNode })[] = [
    ...templates.map((t) => ({ ...t, icon: ICONS[t.objective] ?? <FileText className="size-5" /> })),
    { id: "", name: "Halaman kosong", description: "Mulai dari nol dan susun block sendiri.", objective: "OTHER", icon: <FileText className="size-5" /> },
  ];

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="brandId" value={brandId} />
      <input type="hidden" name="templateId" value={templateId} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {options.map((t) => (
          <button
            type="button"
            key={t.id || "blank"}
            onClick={() => setTemplateId(t.id)}
            className={cn(
              "rounded-xl border bg-card p-4 text-left transition-shadow hover:shadow-sm",
              templateId === t.id ? "border-brand ring-2 ring-brand/30" : "",
            )}
          >
            <div className="mb-3 grid size-9 place-items-center rounded-lg bg-brand-muted text-accent-foreground">{t.icon}</div>
            <div className="font-medium text-ink">{t.name}</div>
            <div className="mt-1 text-sm text-muted-foreground">{t.description}</div>
          </button>
        ))}
      </div>
      <div className="grid max-w-2xl gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="title">Nama halaman</Label>
          <Input
            id="title"
            name="title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            placeholder="Order Niera"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="slug">Link</Label>
          <div className="flex items-center rounded-md border focus-within:ring-2 focus-within:ring-ring/50">
            <span className="pl-3 text-sm text-muted-foreground">{brandSlug}.scail.id/</span>
            <input
              id="slug"
              name="slug"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
              className="h-9 min-w-0 flex-1 bg-transparent pr-3 text-sm outline-none"
              placeholder="order-niera"
            />
          </div>
        </div>
        {state?.error ? <p className="text-sm text-destructive sm:col-span-2">{state.error}</p> : null}
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? "Membuat…" : "Buat & buka editor"}</Button>
        </div>
      </div>
    </form>
  );
}
