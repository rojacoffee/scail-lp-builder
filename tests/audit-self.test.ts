import { describe, expect, it } from "vitest";
import { clearLoginFailures, loginRateLimit, recordLoginFailure } from "@/lib/rate-limit";
import { isCalendarDate } from "@/lib/dates";

describe("login throttle", () => {
  it("does not let a stranger lock another IP out of an account", () => {
    for (let i = 0; i < 5; i++) recordLoginFailure("198.51.100.1", "victim");
    expect(loginRateLimit("198.51.100.1", "victim").ok).toBe(false);
    expect(loginRateLimit("203.0.113.7", "victim").ok).toBe(true);
  });
  it("only counts failures, and success clears this IP's strikes", () => {
    for (let i = 0; i < 4; i++) recordLoginFailure("192.0.2.5", "owner");
    expect(loginRateLimit("192.0.2.5", "owner").ok).toBe(true);
    clearLoginFailures("192.0.2.5", "owner");
    for (let i = 0; i < 4; i++) recordLoginFailure("192.0.2.5", "owner");
    expect(loginRateLimit("192.0.2.5", "owner").ok).toBe(true);
  });
  it("caps attacks spread over many IPs", () => {
    for (let i = 0; i < 50; i++) recordLoginFailure(`10.0.${i}.1`, "spread");
    expect(loginRateLimit("10.9.9.9", "spread").ok).toBe(false);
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
