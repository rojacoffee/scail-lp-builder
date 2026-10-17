// Renders saved Puck data to static markup for published pages, without
// loading Puck itself. Walks data.content and calls the shared block renders.
import type { ReactNode } from "react";
import type { RenderCtx } from "./components";
import { BLOCK_RENDERS, SLOT_PROPS } from "./registry";

export type BlockData = { type: string; props: Record<string, unknown> & { id?: string } };
export type PageData = {
  root?: { props?: Record<string, unknown> };
  content?: BlockData[];
  zones?: Record<string, BlockData[]>;
};

export function renderBlocks(blocks: BlockData[] | undefined, ctx: RenderCtx): ReactNode[] {
  // Old or hand-edited data: anything that is not a list of blocks renders as nothing.
  if (!Array.isArray(blocks)) return [];
  return blocks.map((block, i) => {
    const render = block && Object.hasOwn(BLOCK_RENDERS, block.type) ? BLOCK_RENDERS[block.type] : undefined;
    if (!render) return null;
    const slotProp = SLOT_PROPS[block.type];
    const children = slotProp ? renderBlocks(block.props[slotProp] as BlockData[] | undefined, ctx) : undefined;
    return (
      <BlockShell key={block.props.id ?? i} id={block.props.id}>
        {safeRender(() => render(block.props, ctx, children), block.type)}
      </BlockShell>
    );
  });
}

function safeRender(fn: () => ReactNode, type: string): ReactNode {
  try {
    return fn();
  } catch (e) {
    console.error("block render failed", type, e);
    return null;
  }
}

/** data-b carries the block id for the analytics tracker (clicks, section views). */
function BlockShell({ id, children }: { id?: string; children: ReactNode }) {
  return <div data-b={id || undefined}>{children}</div>;
}

/** Walk every block (including slot children). */
export function walkBlocks(data: PageData, visit: (block: BlockData) => void) {
  const walk = (blocks: BlockData[] | undefined) => {
    if (!Array.isArray(blocks)) return;
    for (const block of blocks) {
      if (!block || typeof block.type !== "string" || !block.props || typeof block.props !== "object") continue;
      visit(block);
      const slotProp = SLOT_PROPS[block.type];
      if (slotProp) walk(block.props[slotProp] as BlockData[] | undefined);
    }
  };
  walk(data.content);
}
