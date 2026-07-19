import { describe, expect, it } from "vitest";
import { createSessionValue, verifyAccessToken, verifySessionValue } from "@/lib/auth";

describe("dashboard access", () => {
  it("compares access tokens without accepting a near match", () => {
    expect(verifyAccessToken("correct horse", "correct horse")).toBe(true);
    expect(verifyAccessToken("correct horse!", "correct horse")).toBe(false);
  });

  it("signs and verifies an expiring session cookie", () => {
    const session = createSessionValue("secret", 2_000_000_000_000);
    expect(verifySessionValue(session, "secret", 1_999_999_999_000)).toBe(true);
    expect(verifySessionValue(session, "wrong", 1_999_999_999_000)).toBe(false);
    expect(verifySessionValue(session, "secret", 2_000_000_000_001)).toBe(false);
  });
});
