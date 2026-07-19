import { describe, expect, it } from "vitest";
import { normalizeBook, normalizeGammaEvent } from "@/lib/polymarket";

describe("normalizeGammaEvent", () => {
  it("keeps opaque token ids as strings and extracts strikes", () => {
    const result = normalizeGammaEvent({
      id: "event-1",
      slug: "bitcoin-above-on-july-21-2026",
      title: "Bitcoin above ___ on July 21?",
      endDate: "2026-07-21T16:00:00Z",
      markets: [{
        id: "market-1",
        question: "Will Bitcoin be above $72,000 on July 21?",
        groupItemTitle: "72,000",
        clobTokenIds: '["123456789012345678901234567890","987654321098765432109876543210"]',
        outcomes: '["Yes","No"]',
        outcomePrices: '["0.014","0.986"]',
        active: true,
        closed: false,
      }],
    });

    expect(result.markets[0].strike).toBe(72_000);
    expect(result.markets[0].yesTokenId).toBe("123456789012345678901234567890");
    expect(typeof result.markets[0].yesTokenId).toBe("string");
  });
});

describe("normalizeBook", () => {
  it("selects the highest bid and lowest ask even when levels are unsorted", () => {
    const book = normalizeBook({
      asset_id: "opaque-token",
      bids: [{ price: "0.01", size: "10" }, { price: "0.012", size: "20" }],
      asks: [{ price: "0.02", size: "5" }, { price: "0.014", size: "40" }],
    });
    expect(book.bid).toBe(0.012);
    expect(book.ask).toBe(0.014);
    expect(book.midpoint).toBeCloseTo(0.013);
    expect(book.askDepth).toBe(40);
  });
});
