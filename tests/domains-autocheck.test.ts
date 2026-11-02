import { describe, expect, it } from "vitest";
import { saasCheckDue } from "@/lib/domains";

const MIN = 60_000;
const now = Date.UTC(2026, 10, 3, 10, 0);
const at = (minutesAgo: number) => new Date(now - minutesAgo * MIN);

describe("auto-check schedule for CNAME domains", () => {
  it("checks every tick during the first hour", () => {
    expect(saasCheckDue({ createdAt: at(5), lastCheckedAt: at(2) }, now)).toBe("check");
    expect(saasCheckDue({ createdAt: at(59), lastCheckedAt: at(1) }, now)).toBe("check");
  });
  it("checks every 10 minutes after the first hour", () => {
    expect(saasCheckDue({ createdAt: at(120), lastCheckedAt: at(4) }, now)).toBe("wait");
    expect(saasCheckDue({ createdAt: at(120), lastCheckedAt: at(10) }, now)).toBe("check");
    expect(saasCheckDue({ createdAt: at(120), lastCheckedAt: null }, now)).toBe("check");
  });
  it("gives up after 7 days", () => {
    expect(saasCheckDue({ createdAt: at(7 * 24 * 60 + 1), lastCheckedAt: at(10) }, now)).toBe("give-up");
  });
});
