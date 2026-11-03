// Block type → render function. Shared by the Puck config (editor) and the
// published-page renderer, so both produce identical markup.
import type { ReactNode } from "react";
import {
  ButtonBlock,
  ButtonStackBlock,
  CountdownBlock,
  GalleryBlock,
  HeadingBlock,
  ImageBlock,
  LogoStripBlock,
  ProductGridBlock,
  SectionBlock,
  SpacerBlock,
  StickyCtaBlock,
  TextBlock,
  VideoBlock,
  type RenderCtx,
} from "./components";
import { LeadFormBlock } from "./lead-form";
import { FaqBlock, TestimonialBlock } from "./proof";
import { SocialProofBlock } from "./social-proof";

// Props arrive as JSON from the database, so each render takes `any` here and
// relies on the field defaults defined in config.tsx.
/* eslint-disable @typescript-eslint/no-explicit-any */
type BlockRender = (props: any, ctx: RenderCtx, children?: ReactNode) => ReactNode;

export const BLOCK_RENDERS: Record<string, BlockRender> = {
  Image: ImageBlock,
  Button: ButtonBlock,
  ButtonStack: ButtonStackBlock,
  ProductGrid: ProductGridBlock,
  Heading: HeadingBlock,
  Text: TextBlock,
  Spacer: SpacerBlock,
  LogoStrip: LogoStripBlock,
  Gallery: GalleryBlock,
  Video: VideoBlock,
  Countdown: CountdownBlock,
  StickyCta: StickyCtaBlock,
  Section: SectionBlock,
  LeadForm: LeadFormBlock,
  Testimonial: TestimonialBlock,
  Faq: FaqBlock,
  SocialProof: SocialProofBlock,
};

/** Block types holding a nested slot, and the prop name of that slot. */
export const SLOT_PROPS: Record<string, string> = { Section: "content" };
