import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { decryptSecret, encryptSecret, sha256 } = await import("@/lib/crypto");
const { readCapiTokens, writeCapiTokens } = await import("@/lib/capi");

describe("secrets", () => {
  it("round-trips and rejects tampering", () => {
    const enc = encryptSecret("EAAtoken");
    expect(enc).not.toContain("EAAtoken");
    expect(decryptSecret(enc)).toBe("EAAtoken");
    const parts = enc.split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    expect(decryptSecret(parts.join("."))).toBeNull();
  });
  it("stores CAPI tokens per pixel", () => {
    const blob = writeCapiTokens({ "123456789012345": "tok-a" });
    expect(readCapiTokens(blob)).toEqual({ "123456789012345": "tok-a" });
    expect(writeCapiTokens({})).toBeNull();
    expect(readCapiTokens("garbage")).toEqual({});
  });
  it("hashes like Meta expects (lowercase hex sha256)", () => {
    expect(sha256("6281234567890")).toMatch(/^[a-f0-9]{64}$/);
  });
});
