// GET form for date range and dimension filters (one row above the charts).
import Link from "next/link";
import { wibDate } from "@/lib/analytics/queries";

type Opt = { value: string; label: string };

export function RangeFilter({
  base,
  from,
  to,
  selects = [],
}: {
  base: string;
  from: string;
  to: string;
  selects?: { name: string; label: string; value: string; options: Opt[] }[];
}) {
  const today = wibDate(0);
  const presets = [
    { label: "Hari ini", from: today },
    { label: "7 hari", from: wibDate(6) },
    { label: "30 hari", from: wibDate(29) },
    { label: "90 hari", from: wibDate(89) },
  ];
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => {
          const active = from === p.from && to === today;
          return (
            <Link
              key={p.label}
              href={`${base}?from=${p.from}&to=${today}`}
              className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-xs ${active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {p.label}
            </Link>
          );
        })}
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted-foreground">
          Dari
          <input type="date" name="from" defaultValue={from} className="mt-0.5 block h-8 rounded-md border bg-card px-2 text-sm text-foreground" />
        </label>
        <label className="text-xs text-muted-foreground">
          Sampai
          <input type="date" name="to" defaultValue={to} className="mt-0.5 block h-8 rounded-md border bg-card px-2 text-sm text-foreground" />
        </label>
        {selects.map((s) => (
          <label key={s.name} className="text-xs text-muted-foreground">
            {s.label}
            <select name={s.name} defaultValue={s.value} className="mt-0.5 block h-8 max-w-48 rounded-md border bg-card px-2 text-sm text-foreground">
              <option value="">Semua</option>
              {s.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button type="submit" className="min-h-11 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground">
          Terapkan
        </button>
      </form>
    </div>
  );
}
