"use client";

import { useMemo, useRef, useState } from "react";

// Two-series line chart on one axis (both are visitor counts). Slots 1-2 of the
// validated reference palette; legend + end labels so identity is never color-only;
// crosshair tooltip lists both series; a table view is one click away.

type Point = { day: string; visitors: number; ctaVisitors: number };

const SERIES = [
  { key: "visitors" as const, label: "Pengunjung", color: "var(--chart-blue)" },
  { key: "ctaVisitors" as const, label: "Pengunjung yang klik CTA", color: "var(--chart-orange)" },
];

const W = 720;
const H = 220;
const PAD = { top: 16, right: 56, bottom: 28, left: 40 };

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => v / s <= 4) ?? mag * 10;
  return Math.ceil(v / step) * step;
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

export function TrendChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const max = useMemo(() => niceMax(Math.max(1, ...data.map((d) => d.visitors))), [data]);
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const labelEvery = Math.max(1, Math.ceil(data.length / 7));

  const onMove = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || data.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - PAD.left) / iw) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };

  if (table) {
    return (
      <div className="space-y-2">
        <button type="button" onClick={() => setTable(false)} className="text-xs text-muted-foreground underline">
          Tampilkan grafik
        </button>
        <div className="max-h-72 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Tanggal</th>
                {SERIES.map((s) => (
                  <th key={s.key} className="px-3 py-2 text-right font-medium">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((d) => (
                <tr key={d.day}>
                  <td className="px-3 py-1.5">{fmtDay(d.day)}</td>
                  {SERIES.map((s) => (
                    <td key={s.key} className="px-3 py-1.5 text-right tabular-nums">{d[s.key].toLocaleString("id-ID")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const h = hover != null ? data[hover] : null;
  const last = data[data.length - 1];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-label="Legenda">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setTable(true)} className="text-xs text-muted-foreground underline">
          Lihat sebagai tabel
        </button>
      </div>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label="Tren harian pengunjung dan pengunjung yang klik CTA"
          onPointerMove={(e) => onMove(e.clientX)}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-border" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
                {Math.round(t).toLocaleString("id-ID")}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            i % labelEvery === 0 || i === data.length - 1 ? (
              <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                {fmtDay(d.day)}
              </text>
            ) : null,
          )}
          {SERIES.map((s) => (
            <polyline
              key={s.key}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={data.map((d, i) => `${x(i)},${y(d[s.key])}`).join(" ")}
            />
          ))}
          {last
            ? SERIES.map((s) => (
                <text key={s.key} x={x(data.length - 1) + 6} y={y(last[s.key])} dy="0.32em" className="fill-foreground text-[11px] font-medium tabular-nums">
                  {last[s.key].toLocaleString("id-ID")}
                </text>
              ))
            : null}
          {h && hover != null ? (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} stroke="currentColor" className="text-muted-foreground" strokeWidth={1} />
              {SERIES.map((s) => (
                <circle key={s.key} cx={x(hover)} cy={y(h[s.key])} r={4} fill={s.color} stroke="var(--card)" strokeWidth={2} />
              ))}
            </g>
          ) : null}
        </svg>
        {h && hover != null ? (
          <div
            className="pointer-events-none absolute top-1 rounded-md border bg-popover px-3 py-2 text-xs whitespace-nowrap shadow-sm"
            style={{ left: `${(x(hover) / W) * 100}%`, transform: x(hover) > W / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}
          >
            <div className="mb-1 text-muted-foreground">{fmtDay(h.day)}</div>
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span className="inline-block size-2 rounded-full" style={{ background: s.color }} />
                <span className="font-semibold text-foreground tabular-nums">{h[s.key].toLocaleString("id-ID")}</span>
                <span className="text-muted-foreground">{s.label}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
