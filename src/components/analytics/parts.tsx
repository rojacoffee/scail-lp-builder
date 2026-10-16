// Server-rendered analytics pieces: stat tiles and single-series bar lists.
import type { ReactNode } from "react";

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%` : "–");
export const num = (v: number) => v.toLocaleString("id-ID");

/** Horizontal bars for one measure (single hue, so no legend; the label is in the row). */
export function BarList({
  rows,
  max,
  empty,
}: {
  rows: { key: string; label: ReactNode; value: number; display: string; note?: ReactNode; indent?: boolean }[];
  max: number;
  empty?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty ?? "Belum ada data."}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className={r.indent ? "pl-4" : ""} title={`${typeof r.label === "string" ? r.label : ""} ${r.display}`.trim()}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink">{r.label}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              <span className="font-medium text-ink">{r.display}</span>
              {r.note ? <> · {r.note}</> : null}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full" style={{ width: `${max > 0 ? Math.max(1.5, (r.value / max) * 100) : 0}%`, background: "#2a78d6" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
