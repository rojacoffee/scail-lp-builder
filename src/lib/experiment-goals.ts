import type { PageData } from "@/blocks/render";
import { clickInventory } from "@/lib/page-data";

/** Goal choices for an experiment: any CTA, lead form, or one specific button of page A. */
export function goalOptions(data: PageData | null): { value: string; label: string }[] {
  const out = [
    { value: "cta", label: "Klik tombol apa saja (CTA)" },
    { value: "lead", label: "Isi form lead" },
  ];
  if (!data) return out;
  const seen = new Set<string>();
  for (const row of clickInventory(data, false, null)) {
    if (row.blockType === "LeadForm") continue;
    const label = row.label.slice(0, 80);
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ value: `cta:${label}`, label: `Klik tombol "${label}"` });
  }
  return out;
}

export function goalLabel(goal: string): string {
  if (goal === "lead") return "Isi form lead";
  if (goal.startsWith("cta:")) return `Klik "${goal.slice(4)}"`;
  return "Klik tombol apa saja";
}
