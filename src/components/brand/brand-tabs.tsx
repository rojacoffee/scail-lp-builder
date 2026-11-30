"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { PanelsTopLeft, ChartNoAxesCombined, Split, ReceiptText, ContactRound, Code2, Globe2, Settings2 } from "lucide-react";

export function BrandTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/app/b/${slug}`;
  const tabs = [
    { href: base, label: "Halaman", match: (p: string) => p === base || p.startsWith(`${base}/new`) || p.startsWith(`${base}/trash`) || (p.startsWith(`${base}/pages/`) && !/\/(analytics|heatmap|optimizer|speed)$/.test(p)) },
    { href: `${base}/analytics`, label: "Analytics", match: (p: string) => p.startsWith(`${base}/analytics`) || /\/(analytics|heatmap|optimizer|speed)$/.test(p) },
    { href: `${base}/experiments`, label: "A/B test", match: (p: string) => p.startsWith(`${base}/experiments`) },
    { href: `${base}/orders`, label: "Order WA", match: (p: string) => p.startsWith(`${base}/orders`) },
    { href: `${base}/leads`, label: "Lead", match: (p: string) => p.startsWith(`${base}/leads`) || p.startsWith(`${base}/buyers`) },
    { href: `${base}/tracking`, label: "Pixel & kode", match: (p: string) => p.startsWith(`${base}/tracking`) },
    { href: `${base}/domains`, label: "Domain", match: (p: string) => p.startsWith(`${base}/domains`) },
    { href: `${base}/settings`, label: "Pengaturan", match: (p: string) => p.startsWith(`${base}/settings`) },
  ];
  const navRef = useRef<HTMLElement>(null);
  const icons = [PanelsTopLeft, ChartNoAxesCombined, Split, ReceiptText, ContactRound, Code2, Globe2, Settings2];
  // On narrow screens the strip scrolls: bring the active tab into view.
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);
  return (
    <nav ref={navRef} aria-label="Menu brand" className="brand-tabs">
      {tabs.map((t, index) => {
        const Icon = icons[index];
        return (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.match(pathname) ? "page" : undefined}
          className={cn(
            "brand-tab",
            t.match(pathname) ? "brand-tab-active" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon size={16} aria-hidden="true" />{t.label}
        </Link>
      ); })}
    </nav>
  );
}
