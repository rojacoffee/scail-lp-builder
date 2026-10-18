"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Click heatmap over a tracker-free preview of one page version. Each click is
// stored relative to its block (x, y in 0..1), so positions are rebuilt from the
// block boxes in the preview and stay correct when content height changes.

export type HeatPoint = { blockId: string; x: number; y: number; type: string };

// Classic heatmap ramp, requested explicitly: blue (rare) → green → yellow → red (hot).
const STOPS: [number, string][] = [
  [0.0, "rgba(42,120,214,0)"],
  [0.2, "#2a78d6"],
  [0.45, "#1baf7a"],
  [0.7, "#eda100"],
  [1.0, "#e34948"],
];

function buildLut(): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 1;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  for (const [o, col] of STOPS) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 1);
  return ctx.getImageData(0, 0, 256, 1).data;
}

type Mode = "all" | "frustration";

export function HeatmapView({ previewUrl, width, points }: { previewUrl: string; width: number; points: HeatPoint[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [height, setHeight] = useState(800);
  const [scale, setScale] = useState(1);
  const [mode, setMode] = useState<Mode>("all");
  const [markers, setMarkers] = useState(true);
  const [placed, setPlaced] = useState(0);
  const [opacity, setOpacity] = useState(0.75);

  const draw = useCallback(() => {
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    const doc = frame?.contentDocument;
    if (!frame || !canvas || !doc?.body) return;
    const h = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight);
    setHeight(h);
    frame.style.height = `${h}px`;
    canvas.width = width;
    canvas.height = h;

    const boxes = new Map<string, DOMRect>();
    doc.querySelectorAll<HTMLElement>("[data-b]").forEach((el) => boxes.set(el.dataset.b!, el.getBoundingClientRect()));
    const used = points.filter((p) => (mode === "all" ? true : p.type === "dead" || p.type === "rage"));
    const xy = used.flatMap((p) => {
      const r = boxes.get(p.blockId);
      return r && r.width > 0 && r.height > 0 ? [{ x: r.left + p.x * r.width, y: r.top + p.y * r.height, type: p.type }] : [];
    });
    setPlaced(xy.length);

    // 1) Accumulate intensity as alpha on a grayscale layer.
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, width, h);
    const radius = Math.max(18, Math.round(width / 22));
    const alpha = Math.min(0.35, Math.max(0.05, 6 / Math.sqrt(xy.length + 1)));
    for (const p of xy) {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      g.addColorStop(0, `rgba(0,0,0,${alpha})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
    }
    // 2) Colorize: alpha → color ramp.
    if (xy.length) {
      const img = ctx.getImageData(0, 0, width, h);
      const lut = buildLut();
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        if (!a) continue;
        const o = a * 4;
        d[i] = lut[o];
        d[i + 1] = lut[o + 1];
        d[i + 2] = lut[o + 2];
        d[i + 3] = Math.min(255, a * 1.6 + 40);
      }
      ctx.putImageData(img, 0, 0);
    }
    // 3) Frustration markers on top.
    if (markers) {
      for (const p of xy) {
        if (p.type === "rage") {
          ctx.strokeStyle = "#e34948";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(p.x - 6, p.y - 6);
          ctx.lineTo(p.x + 6, p.y + 6);
          ctx.moveTo(p.x + 6, p.y - 6);
          ctx.lineTo(p.x - 6, p.y + 6);
          ctx.stroke();
        } else if (p.type === "dead") {
          ctx.strokeStyle = "rgba(17,17,17,.75)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }, [points, width, mode, markers]);

  // Fit the device width into the available space.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  // Redraw when the preview's images finish loading (layout may shift).
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(draw, 150);
    };
    const onLoad = () => {
      draw();
      frame.contentDocument?.querySelectorAll("img").forEach((img) => {
        img.loading = "eager";
        if (!img.complete) img.addEventListener("load", schedule, { once: true });
      });
    };
    frame.addEventListener("load", onLoad);
    if (frame.contentDocument?.readyState === "complete") onLoad();
    return () => {
      frame.removeEventListener("load", onLoad);
      if (timer) clearTimeout(timer);
    };
  }, [draw]);

  useEffect(() => {
    draw();
  }, [draw]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Klik yang ditampilkan">
          {(
            [
              ["all", "Semua klik"],
              ["frustration", "Klik frustrasi saja"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={mode === v}
              onClick={() => setMode(v)}
              className={`min-h-11 rounded-lg px-3 py-2 text-xs ${mode === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={markers} onChange={(e) => setMarkers(e.target.checked)} />
          Tandai rage (✕ merah) dan dead click (○)
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Ketebalan
          <input type="range" min={0.3} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} aria-label="Ketebalan heatmap" />
        </label>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Jarang</span>
          <span className="h-2.5 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${STOPS.slice(1).map(([o, c]) => `${c} ${o * 100}%`).join(", ")})` }} />
          <span>Sering</span>
        </div>
        <span className="text-xs text-muted-foreground">{placed.toLocaleString("id-ID")} klik ditampilkan</span>
      </div>
      <div ref={wrapRef} className="w-full overflow-hidden rounded-xl border bg-muted/40">
        <div style={{ width: width * scale, height: height * scale }} className="mx-auto">
          <div className="relative origin-top-left" style={{ width, height, transform: `scale(${scale})` }}>
            <iframe ref={frameRef} src={previewUrl} title="Preview halaman" sandbox="allow-same-origin" className="absolute inset-0 block border-0 bg-white" style={{ width, height }} scrolling="no" />
            <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" style={{ width, height, opacity }} />
          </div>
        </div>
      </div>
    </div>
  );
}
