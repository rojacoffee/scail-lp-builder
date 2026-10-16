"use client";

import { useMemo, useState, useTransition } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { setPixelOverrideAction } from "@/app/actions/tracking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PagePixels({ pageId, meta, tiktok, override }: { pageId: string; meta: string[]; tiktok: string[]; override: string[] }) {
  const all = [...meta.map((id) => ({ id, kind: "Meta" })), ...tiktok.map((id) => ({ id, kind: "TikTok" }))];
  const [chosen, setChosen] = useState<Set<string>>(new Set(override.length ? override : all.map((p) => p.id)));
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        {all.map((p) => (
          <label key={p.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
            <input
              type="checkbox"
              checked={chosen.has(p.id)}
              onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(p.id);
                else next.delete(p.id);
                setChosen(next);
              }}
            />
            <span className="text-muted-foreground">{p.kind}</span>
            <span className="font-mono">{p.id}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Default semua Pixel brand aktif. Hilangkan centang untuk halaman yang khusus campaign tertentu.</p>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setPixelOverrideAction(pageId, [...chosen]);
            if (res?.error) toast.error(res.error);
            else if (res?.ok) toast.success(res.ok);
          })
        }
      >
        Simpan pixel halaman
      </Button>
    </div>
  );
}

const PRESETS: Record<string, { label: string; source: string; medium: string; campaign: string; content: string }> = {
  meta: { label: "Meta Ads (otomatis isi nama campaign & iklan)", source: "facebook", medium: "paid_social", campaign: "{{campaign.name}}", content: "{{ad.name}}" },
  tiktok: { label: "TikTok Ads (otomatis)", source: "tiktok", medium: "paid_social", campaign: "__CAMPAIGN_NAME__", content: "__CID_NAME__" },
  igbio: { label: "Bio Instagram", source: "instagram", medium: "bio", campaign: "bio", content: "" },
  wa: { label: "Broadcast WhatsApp", source: "whatsapp", medium: "broadcast", campaign: "", content: "" },
  custom: { label: "Isi sendiri", source: "", medium: "", campaign: "", content: "" },
};

export function UtmBuilder({ bases, pageSlug }: { bases: { label: string; url: string }[]; pageSlug: string }) {
  const [base, setBase] = useState(bases[0]?.url ?? "");
  const [preset, setPreset] = useState("meta");
  const [v, setV] = useState({ ...PRESETS.meta, term: "" });

  const url = useMemo(() => {
    const params: string[] = [];
    // Keep ad-platform macros ({{…}}, __…__) unencoded so Meta/TikTok can expand them.
    const enc = (s: string) => (/^(\{\{.+\}\}|__[A-Z_]+__)$/.test(s) ? s : encodeURIComponent(s));
    for (const [k, val] of [
      ["utm_source", v.source],
      ["utm_medium", v.medium],
      ["utm_campaign", v.campaign],
      ["utm_content", v.content],
      ["utm_term", v.term],
    ] as const) {
      if (val.trim()) params.push(`${k}=${enc(val.trim())}`);
    }
    return params.length ? `${base}?${params.join("&")}` : base;
  }, [base, v]);

  const field = (key: keyof typeof v, label: string, placeholder = "") => (
    <div className="space-y-1.5">
      <Label htmlFor={`utm-${key}`}>{label}</Label>
      <Input id={`utm-${key}`} value={v[key]} placeholder={placeholder} onChange={(e) => setV({ ...v, [key]: e.target.value })} className="font-mono text-sm" />
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="utm-base">Alamat halaman</Label>
          <select id="utm-base" value={base} onChange={(e) => setBase(e.target.value)} className="h-9 w-full rounded-md border bg-card px-3 text-sm">
            {bases.map((b) => (
              <option key={b.url} value={b.url}>
                {b.url.replace(/^https?:\/\//, "")}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="utm-preset">Template</Label>
          <select
            id="utm-preset"
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value);
              setV({ ...PRESETS[e.target.value], term: "" });
            }}
            className="h-9 w-full rounded-md border bg-card px-3 text-sm"
          >
            {Object.entries(PRESETS).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        {field("source", "utm_source", "facebook")}
        {field("medium", "utm_medium", "paid_social")}
        {field("campaign", "utm_campaign", `promo-${pageSlug}`)}
        {field("content", "utm_content", "video-a")}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="min-w-0 flex-1 rounded-md border bg-muted/40 px-3 py-2 font-mono text-sm break-all select-all">{url}</div>
        <Button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            toast.success("Link tersalin");
          }}
        >
          <Copy className="size-4" /> Salin
        </Button>
      </div>
      {preset === "meta" ? (
        <p className="text-xs text-muted-foreground">
          {"{{campaign.name}}"} dan {"{{ad.name}}"} diganti otomatis oleh Meta. Bisa juga ditempel di kolom URL parameters iklan (bagian setelah tanda ?).
        </p>
      ) : null}
    </div>
  );
}
