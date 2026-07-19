import { describe, expect, it } from "vitest";
import { marketRequestSchema, snapshotRequestSchema } from "@/lib/validation";

describe("marketRequestSchema", () => {
  it("accepts the approved Polymarket event URLs and volatility settings", () => {
    const result = marketRequestSchema.parse({
      events: ["https://polymarket.com/event/bitcoin-above-on-july-21-2026"],
      volatility: { BTC: 0.55, ETH: 0.7 },
    });
    expect(result.events).toHaveLength(1);
  });

  it("limits requests so the dashboard cannot become an open proxy", () => {
    expect(() => marketRequestSchema.parse({ events: Array.from({ length: 9 }, (_, i) => `event-${i}`) })).toThrow();
  });
});

describe("snapshotRequestSchema", () => {
  it("requires a coherent snapshot payload", () => {
    expect(() => snapshotRequestSchema.parse({ id: "bad", quotes: [] })).toThrow();
  });
});
