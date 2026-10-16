"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function BrandTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/app/b/${slug}`;
  const tabs = [
    { href: base, label: "Halaman", match: (p: string) => p === base || p.startsWith(`${base}/new`) || p.startsWith(`${base}/trash`) || (p.startsWith(`${base}/pages/`) && !/\/(analytics|heatmap|optimizer)$/.test(p)) },
    { href: `${base}/analytics`, label: "Analytics", match: (p: string) => p.startsWith(`${base}/analytics`) || /\/(analytics|heatmap|optimizer)$/.test(p) },
    { href: `${base}/experiments`, label: "A/B test", match: (p: string) => p.startsWith(`${base}/experiments`) },
    { href: `${base}/leads`, label: "Lead", match: (p: string) => p.startsWith(`${base}/leads`) },
    { href: `${base}/tracking`, label: "Pixel & kode", match: (p: string) => p.startsWith(`${base}/tracking`) },
    { href: `${base}/domains`, label: "Domain", match: (p: string) => p.startsWith(`${base}/domains`) },
    { href: `${base}/settings`, label: "Pengaturan", match: (p: string) => p.startsWith(`${base}/settings`) },
  ];
  const navRef = useRef<HTMLElement>(null);
  // On narrow screens the strip scrolls: bring the active tab into view.
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);
  return (
    <nav ref={navRef} aria-label="Menu brand" className="-mb-px mt-4 flex gap-5 overflow-x-auto">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.match(pathname) ? "page" : undefined}
          className={cn(
            "border-b-2 pb-2.5 text-sm whitespace-nowrap transition-colors",
            t.match(pathname) ? "border-brand font-medium text-ink" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
