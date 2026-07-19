import { describe, expect, it } from "vitest";
import { snapshotToCsv } from "@/lib/snapshot";
import type { CurveSnapshot } from "@/lib/types";

describe("snapshotToCsv", () => {
  it("exports one row per quote with executable yes and no prices", () => {
    const snapshot: CurveSnapshot = {
      id: "snap-1",
      capturedAt: "2026-07-19T12:00:00.000Z",
      spot: { BTC: 63_000, ETH: 3_200 },
      quotes: [{
        id: "q1", eventSlug: "btc", marketId: "m1", asset: "BTC", strike: 72_000,
        expiry: "2026-07-21T16:00:00.000Z", yesTokenId: "yes", noTokenId: "no",
        yes: { bid: 0.012, ask: 0.014, midpoint: 0.013, spread: 0.002, bidDepth: 25, askDepth: 40 },
        no: { bid: 0.985, ask: 0.988, midpoint: 0.9865, spread: 0.003, bidDepth: 60, askDepth: 45 },
        fetchedAt: "2026-07-19T12:00:00.000Z",
      }],
    };
    const csv = snapshotToCsv(snapshot);
    expect(csv).toContain("yes_bid,yes_ask,no_bid,no_ask");
    expect(csv).toContain("0.012,0.014,0.985,0.988");
  });
});
