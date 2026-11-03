import "server-only";
import { prisma } from "@/lib/prisma";
import { resolveSite } from "@/lib/site";
import { rateLimit } from "@/lib/rate-limit";
import { proofItems } from "@/lib/buyers";
import { walkBlocks, type PageData } from "@/blocks/render";
import { SOCIAL_PROOF_DEFAULTS, type SocialProofProps } from "@/blocks/social-proof";
import type { BuyerSource } from "@/generated/prisma/client";

/** GET /lpb-sp?p=<page>&b=<block> on a brand host: masked buyers for one published notification block. */
export async function socialProofFeed(site: string, pageId: string, blockId: string, ip: string): Promise<{ status: number; body: unknown }> {
  if (!/^[\w-]{4,40}$/.test(pageId) || !/^[\w-]{1,80}$/.test(blockId)) return { status: 400, body: { items: [] } };
  if (!rateLimit(`sp-ip:${ip}`, 60, 60_000).ok) return { status: 429, body: { items: [] } };
  const resolved = await resolveSite(site);
  if (!resolved) return { status: 404, body: { items: [] } };
  const page = await prisma.page.findFirst({
    where: { id: pageId, status: "PUBLISHED", brand: { slug: resolved.brandSlug, active: true } },
    select: { brandId: true, publishedVersion: { select: { data: true } } },
  });
  if (!page?.publishedVersion) return { status: 404, body: { items: [] } };
  // Settings come from the published block, never from the query string.
  let props: SocialProofProps | null = null;
  walkBlocks(page.publishedVersion.data as unknown as PageData, (b) => {
    if (b.type === "SocialProof" && b.props.id === blockId) props = { ...SOCIAL_PROOF_DEFAULTS, ...(b.props as Partial<SocialProofProps>) } as SocialProofProps;
  });
  if (!props) return { status: 404, body: { items: [] } };
  const p = props as SocialProofProps;
  const { items, weekCount } = await proofItems(page.brandId, {
    sources: p.source && p.source !== "all" ? [p.source as BuyerSource] : null,
    products: String(p.productFilter ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10),
    maxAgeDays: Number(p.maxAgeDays) || 30,
    includeLeads: !!p.includeLeads,
  });
  return { status: 200, body: { items, week: weekCount } };
}
