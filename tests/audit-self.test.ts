import { describe, expect, it } from "vitest";
import { loginRateLimit, loginSucceeded } from "@/lib/rate-limit";
import { isCalendarDate } from "@/lib/dates";

const fail = (ip: string, user: string) => loginRateLimit(ip, user).ok;

describe("login throttle", () => {
  it("reserves each attempt at check time (parallel requests cannot slip through)", () => {
    const results = Array.from({ length: 8 }, () => fail("198.51.100.1", "parallel"));
    expect(results.filter(Boolean).length).toBe(5);
  });
  it("caps unknown IPs per account at 10 attempts", () => {
    let allowed = 0;
    for (let i = 0; i < 20; i++) if (fail(`10.0.${i}.1`, "target")) allowed++;
    expect(allowed).toBe(10);
  });
  it("lets an IP that signed in before through while the account is under attack", () => {
    expect(loginRateLimit("192.0.2.5", "owner").ok).toBe(true);
    loginSucceeded("192.0.2.5", "owner");
    for (let i = 0; i < 20; i++) fail(`10.1.${i}.1`, "owner");
    expect(loginRateLimit("10.1.99.1", "owner").ok).toBe(false);
    expect(loginRateLimit("192.0.2.5", "owner").ok).toBe(true);
  });
  it("a correct password gives the attempt back", () => {
    for (let i = 0; i < 4; i++) fail("192.0.2.9", "typo");
    expect(loginRateLimit("192.0.2.9", "typo").ok).toBe(true);
    loginSucceeded("192.0.2.9", "typo");
    for (let i = 0; i < 4; i++) expect(fail("192.0.2.9", "typo")).toBe(true);
  });
});

describe("calendar dates", () => {
  it("accepts real dates only", () => {
    expect(isCalendarDate("2026-10-17")).toBe(true);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-1-1")).toBe(false);
  });
});
