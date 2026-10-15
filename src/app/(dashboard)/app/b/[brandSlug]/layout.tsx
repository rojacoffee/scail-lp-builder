import { requireBrandBySlug } from "@/lib/auth";
import { BrandTabs } from "@/components/brand/brand-tabs";

export default async function BrandLayout({ children, params }: LayoutProps<"/app/b/[brandSlug]">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  return (
    <div>
      <div className="border-b bg-card px-5 pt-5 md:px-8">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-lg bg-brand-muted font-bold text-accent-foreground uppercase">{brand.name.slice(0, 1)}</div>
          <div className="min-w-0">
            <div className="truncate font-semibold text-ink">{brand.name}</div>
            <div className="text-xs text-muted-foreground">{brand.slug}.scail.id</div>
          </div>
        </div>
        <BrandTabs slug={brand.slug} />
      </div>
      {children}
    </div>
  );
}
