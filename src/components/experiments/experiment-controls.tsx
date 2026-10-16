"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { applyWinnerAction, deleteExperimentAction, setWeightsAction, startExperimentAction, stopExperimentAction, type ExpState } from "@/app/actions/experiments";
import { Button } from "@/components/ui/button";

type V = { id: string; label: string; weight: number; live: boolean };

export function ExperimentControls({ id, status, mode, variants, bestVariantId }: { id: string; status: string; mode: string; variants: V[]; bestVariantId: string | null }) {
  const [pending, start] = useTransition();
  const [weights, setWeights] = useState<Record<string, number>>(Object.fromEntries(variants.map((v) => [v.id, v.weight])));
  const run = (fn: () => Promise<ExpState>, ok?: string) =>
    start(async () => {
      const res = await fn();
      if (res?.error) toast.error(res.error);
      else if (ok) toast.success(ok);
    });

  return (
    <div className="flex flex-col items-end gap-3">
      <div className="flex flex-wrap justify-end gap-2">
        {status === "DRAFT" ? (
          <Button disabled={pending} onClick={() => run(() => startExperimentAction(id), "Test dimulai")}>
            Mulai test
          </Button>
        ) : null}
        {status === "RUNNING" ? (
          <Button variant="outline" disabled={pending} onClick={() => confirm("Hentikan test? Semua pengunjung kembali melihat halaman A.") && run(() => stopExperimentAction(id), "Test dihentikan")}>
            Hentikan
          </Button>
        ) : null}
        {status !== "DRAFT" ? (
          <select
            aria-label="Terapkan pemenang"
            defaultValue=""
            disabled={pending}
            onChange={(e) => {
              const v = variants.find((x) => x.id === e.target.value);
              e.target.value = "";
              if (v && confirm(`Terapkan varian ${v.label}? Test dihentikan${v.label === "A" ? "" : " dan isi varian ini dipublish ke halaman A (link tetap sama)"}.`)) {
                run(() => applyWinnerAction(id, v.id), `Varian ${v.label} diterapkan`);
              }
            }}
            className="h-9 rounded-md border bg-card px-2 text-sm"
          >
            <option value="" disabled>
              Terapkan pemenang…
            </option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                Varian {v.label}
                {v.id === bestVariantId ? " (disarankan)" : ""}
              </option>
            ))}
          </select>
        ) : null}
        {status !== "RUNNING" ? (
          <Button variant="ghost" disabled={pending} onClick={() => confirm("Hapus test ini?") && run(() => deleteExperimentAction(id))}>
            Hapus
          </Button>
        ) : null}
      </div>
      {mode === "FIXED" && status !== "STOPPED" ? (
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
          {variants.map((v) => (
            <label key={v.id} className="flex items-center gap-1">
              {v.label}
              <input
                type="number"
                min={0}
                max={100}
                value={weights[v.id]}
                onChange={(e) => setWeights({ ...weights, [v.id]: Number(e.target.value) })}
                className="h-8 w-16 rounded-md border bg-card px-2 text-right"
                aria-label={`Bobot varian ${v.label}`}
              />
            </label>
          ))}
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setWeightsAction(id, weights), "Bobot tersimpan")}>
            Simpan bobot
          </Button>
        </div>
      ) : null}
    </div>
  );
}
