import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const { allocate, pickVariant, probabilityBest } = await import("@/lib/experiments");

const vs = [
  { id: "a", weight: 50 },
  { id: "b", weight: 50 },
];

describe("A/B allocation", () => {
  it("splits evenly while warming up", () => {
    const r = allocate("SMART", vs, [
      { variantId: "a", pageId: "pa", label: "A", visitors: 40, conversions: 4 },
      { variantId: "b", pageId: "pb", label: "B", visitors: 40, conversions: 12 },
    ]);
    expect(r.warmingUp).toBe(true);
    expect(r.allocation).toEqual({ a: 0.5, b: 0.5 });
  });
  it("leans to the clear winner but keeps a 10% floor", () => {
    const r = allocate("SMART", vs, [
      { variantId: "a", pageId: "pa", label: "A", visitors: 500, conversions: 25 },
      { variantId: "b", pageId: "pb", label: "B", visitors: 500, conversions: 75 },
    ]);
    expect(r.pBest.b).toBeGreaterThan(0.99);
    expect(r.allocation.b).toBeGreaterThan(0.85);
    expect(r.allocation.a).toBeGreaterThanOrEqual(0.1);
    expect(r.allocation.a + r.allocation.b).toBeCloseTo(1, 5);
  });
  it("respects fixed weights", () => {
    const r = allocate("FIXED", [{ id: "a", weight: 80 }, { id: "b", weight: 20 }], []);
    expect(r.allocation).toEqual({ a: 0.8, b: 0.2 });
  });
  it("gives near-equal chances to identical variants", () => {
    const p = probabilityBest([
      { variantId: "a", pageId: "pa", label: "A", visitors: 300, conversions: 30 },
      { variantId: "b", pageId: "pb", label: "B", visitors: 300, conversions: 30 },
    ]);
    expect(Math.abs(p.a - 0.5)).toBeLessThan(0.08);
  });
  it("picks variants in proportion to allocation", () => {
    let b = 0;
    for (let i = 0; i < 5000; i++) if (pickVariant({ a: 0.2, b: 0.8 }) === "b") b++;
    expect(b / 5000).toBeGreaterThan(0.75);
    expect(b / 5000).toBeLessThan(0.85);
  });
});
