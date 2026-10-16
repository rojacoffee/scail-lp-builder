import { describe, expect, it } from "vitest";
import { loginRateLimit, loginSucceeded } from "@/lib/rate-limit";
import { isCalendarDate } from "@/lib/dates";

const attempt = (ip: string, user: string, known = false) => loginRateLimit(ip, user, known).ok;

describe("login throttle", () => {
  it("reserves each attempt at check time (parallel requests cannot slip through)", () => {
    const results = Array.from({ length: 8 }, () => attempt("198.51.100.1", "parallel"));
    expect(results.filter(Boolean).length).toBe(5);
  });
  it("caps unknown devices per account at 10 attempts", () => {
    let allowed = 0;
    for (let i = 0; i < 30; i++) if (attempt(`10.0.${i}.1`, "target")) allowed++;
    expect(allowed).toBe(10);
  });
  it("caps trusted devices too, on their own looser budget", () => {
    let allowed = 0;
    for (let i = 0; i < 40; i++) if (loginRateLimit(`10.3.${i}.1`, "trustcap", true).ok) allowed++;
    expect(allowed).toBe(30);
  });
  it("lets a trusted device through while the account is under attack", () => {
    for (let i = 0; i < 30; i++) attempt(`10.1.${i}.1`, "owner");
    expect(attempt("10.1.99.1", "owner")).toBe(false);
    expect(attempt("192.0.2.5", "owner", true)).toBe(true);
  });
  it("a trusted-device success does not lower the attackers' account counter", () => {
    for (let i = 0; i < 10; i++) attempt(`10.2.${i}.1`, "acct");
    const g = loginRateLimit("192.0.2.6", "acct", true);
    loginSucceeded(g, "192.0.2.6", "acct");
    expect(attempt("10.2.99.1", "acct")).toBe(false);
  });
  it("a correct password gives its own attempt back", () => {
    for (let i = 0; i < 4; i++) attempt("192.0.2.9", "typo");
    const g = loginRateLimit("192.0.2.9", "typo", false);
    expect(g.ok).toBe(true);
    loginSucceeded(g, "192.0.2.9", "typo");
    for (let i = 0; i < 4; i++) expect(attempt("192.0.2.9", "typo")).toBe(true);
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
