import { describe, expect, it } from "vitest";
import {
  calculateQuoteMetrics,
  detectCurveFlags,
  modelProbabilityAbove,
} from "@/lib/analytics";
import type { CurveQuote } from "@/lib/types";

const quote = (overrides: Partial<CurveQuote> = {}): CurveQuote => ({
  id: "btc-72000-jul21",
  eventSlug: "bitcoin-above-on-july-21-2026",
  marketId: "market-1",
  asset: "BTC",
  strike: 72_000,
  expiry: "2026-07-21T16:00:00.000Z",
  yesTokenId: "123456789012345678901234567890",
  noTokenId: "987654321098765432109876543210",
  yes: { bid: 0.012, ask: 0.014, midpoint: 0.013, spread: 0.002, bidDepth: 25, askDepth: 40 },
  no: { bid: 0.985, ask: 0.988, midpoint: 0.9865, spread: 0.003, bidDepth: 60, askDepth: 45 },
  fetchedAt: "2026-07-19T12:00:00.000Z",
  ...overrides,
});

describe("modelProbabilityAbove", () => {
  it("returns a probability near one half at the money", () => {
    expect(modelProbabilityAbove(63_000, 63_000, 2 / 365, 0.6)).toBeCloseTo(0.49, 1);
  });

  it("falls as the strike moves farther above spot", () => {
    const near = modelProbabilityAbove(63_000, 64_000, 4 / 365, 0.6);
    const far = modelProbabilityAbove(63_000, 72_000, 4 / 365, 0.6);
    expect(near).toBeGreaterThan(far);
  });
});

describe("calculateQuoteMetrics", () => {
  it("uses executable asks for long-side edge and paired cost", () => {
    const metrics = calculateQuoteMetrics(quote(), 63_000, 0.6, new Date("2026-07-19T12:00:00.000Z"));
    expect(metrics.yesBuyPrice).toBe(0.014);
    expect(metrics.noBuyPrice).toBe(0.988);
    expect(metrics.pairedAskCost).toBeCloseTo(1.002);
    expect(metrics.distancePercent).toBeCloseTo(14.2857, 3);
    expect(metrics.timeToExpiryDays).toBeCloseTo(2.1667, 3);
  });
});

describe("detectCurveFlags", () => {
  it("flags a higher strike priced above a lower strike at the same expiry", () => {
    const lower = quote({ id: "lower", strike: 70_000, yes: { ...quote().yes, ask: 0.01 } });
    const higher = quote({ id: "higher", strike: 72_000, yes: { ...quote().yes, ask: 0.014 } });
    expect(detectCurveFlags([lower, higher])).toContainEqual(
      expect.objectContaining({ type: "strike-monotonicity", quoteIds: ["lower", "higher"] }),
    );
  });

  it("flags a later expiry priced below an earlier expiry for the same strike", () => {
    const early = quote({ id: "early", expiry: "2026-07-21T16:00:00.000Z", yes: { ...quote().yes, ask: 0.02 } });
    const late = quote({ id: "late", expiry: "2026-07-23T16:00:00.000Z", yes: { ...quote().yes, ask: 0.013 } });
    expect(detectCurveFlags([early, late])).toContainEqual(
      expect.objectContaining({ type: "calendar-inversion", quoteIds: ["early", "late"] }),
    );
  });
});
