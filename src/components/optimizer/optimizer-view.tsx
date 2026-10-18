"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { applySuggestionsAction, runOptimizerAction } from "@/app/actions/optimizer";
import type { OptimizerResult } from "@/lib/ai/optimizer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function RunOptimizer({ pageId }: { pageId: string }) {
  const router = useRouter();
  const [days, setDays] = useState(14);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 rounded-md border bg-card px-2 text-sm" aria-label="Rentang data">
        <option value={7}>7 hari terakhir</option>
        <option value={14}>14 hari terakhir</option>
        <option value={30}>30 hari terakhir</option>
      </select>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await runOptimizerAction(pageId, days);
            if (res.error) toast.error(res.error);
            else toast.success("Analisa selesai");
            router.push(res.reviewId ? `?review=${res.reviewId}` : "?");
            router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
        {pending ? "Menganalisa… (±30 detik)" : "Analisa sekarang"}
      </Button>
    </div>
  );
}

const IMPACT: Record<string, "default" | "secondary" | "outline"> = { tinggi: "default", sedang: "secondary", rendah: "outline" };

type Review = {
  id: string;
  status: string;
  error: string | null;
  model: string;
  range: string;
  createdAt: string;
  visitors: number;
  output: OptimizerResult | null;
  appliedIds: string[];
};

export function ReviewView({ review, editorHref }: { review: Review; editorHref: string }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [applied, setApplied] = useState(false);
  const out = review.output;

  if (review.status !== "DONE" || !out) {
    return <p className="rounded-xl border bg-card p-5 text-sm text-destructive">Analisa {review.createdAt} gagal: {review.error ?? "tidak diketahui"}</p>;
  }
  const applicable = out.suggestions.filter((s) => s.ops.length);
  const apply = (mode: "draft" | "variant") =>
    start(async () => {
      const res = await applySuggestionsAction(review.id, [...selected], mode);
      if (res?.error) toast.error(res.error);
      else if (res?.ok) {
        toast.success(res.ok);
        setApplied(true);
      }
    });

  return (
    <div className="space-y-6">
      <section className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center justify-center rounded-lg bg-muted/50 px-6 py-4">
          <div className="text-4xl font-semibold text-ink tabular-nums">{out.score}</div>
          <div className="text-xs text-muted-foreground">dari 100</div>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">Keyakinan {out.confidence}</Badge>
            <span>
              Data {review.range} · {review.visitors.toLocaleString("id-ID")} pengunjung · {review.createdAt} · {review.model}
            </span>
          </div>
          <p className="text-ink">{out.verdict}</p>
          {out.strategy_check ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-ink">Cek strategi: </span>
              {out.strategy_check}
            </p>
          ) : null}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-semibold text-ink">Temuan</h2>
        <ul className="space-y-3">
          {out.findings.map((f, i) => (
            <li key={i} className="flex gap-3">
              <Badge variant={IMPACT[f.impact] ?? "outline"} className="mt-0.5 shrink-0">
                {f.impact}
              </Badge>
              <div>
                <div className="font-medium text-ink">{f.title}</div>
                <div className="text-sm text-muted-foreground">{f.evidence}</div>
              </div>
            </li>
          ))}
          {out.findings.length === 0 ? <li className="text-sm text-muted-foreground">Tidak ada temuan.</li> : null}
        </ul>
      </section>

      <section className="rounded-xl border bg-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">Saran</h2>
          {applicable.length ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={pending || selected.size === 0} onClick={() => apply("variant")}>
                Buat varian A/B dari saran terpilih
              </Button>
              <Button size="sm" disabled={pending || selected.size === 0} onClick={() => apply("draft")}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Terapkan ke draft
              </Button>
            </div>
          ) : null}
        </div>
        {applied ? (
          <p className="mb-3 rounded-md bg-success/10 px-3 py-2 text-sm text-ink">
            Perubahan ada di draft.{" "}
            <Link href={editorHref} className="underline">
              Buka editor
            </Link>{" "}
            untuk cek lalu Publish.
          </p>
        ) : null}
        <ul className="space-y-3">
          {out.suggestions.map((s) => {
            const can = s.ops.length > 0;
            const done = review.appliedIds.includes(s.id);
            return (
              <li key={s.id} className="flex gap-3 rounded-lg border p-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  disabled={!can}
                  checked={selected.has(s.id)}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(s.id);
                    else next.delete(s.id);
                    setSelected(next);
                  }}
                  aria-label={`Pilih saran: ${s.title}`}
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{s.title}</span>
                    {can ? <Badge variant="secondary">bisa diterapkan otomatis</Badge> : <Badge variant="outline">dikerjakan manual</Badge>}
                    {done ? <Badge variant="outline">sudah diterapkan</Badge> : null}
                  </div>
                  <p className="text-sm text-muted-foreground">{s.why}</p>
                  {s.expected ? <p className="text-xs text-muted-foreground">Perkiraan dampak: {s.expected}</p> : null}
                  {s.ops.some((o) => "url" in o && o.url) ? (
                    <p className="text-xs text-muted-foreground">
                      Link tujuan:{" "}
                      {s.ops
                        .filter((o): o is typeof o & { url: string } => "url" in o && !!o.url)
                        .map((o) => o.url)
                        .join(", ")}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
