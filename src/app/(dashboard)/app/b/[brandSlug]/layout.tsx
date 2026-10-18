import { requireBrandBySlug } from "@/lib/auth";
import { BrandTabs } from "@/components/brand/brand-tabs";

export default async function BrandLayout({ children, params }: LayoutProps<"/app/b/[brandSlug]">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  return (
    <div>
      <div className="brand-header">
        <div className="flex items-center gap-3">
          <div className="brand-header-avatar" aria-hidden="true">{brand.name.slice(0, 1)}</div>
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold tracking-tight text-ink">{brand.name}</div>
            <div className="text-xs text-muted-foreground">{brand.slug}.scail.id</div>
          </div>
        </div>
        <BrandTabs slug={brand.slug} />
      </div>
      {children}
    </div>
  );
}
