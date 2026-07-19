import { describe, expect, it } from "vitest";
import { applyPaperTrade, markPortfolio } from "@/lib/paper";
import type { PaperPortfolio } from "@/lib/types";

const empty: PaperPortfolio = { initialCapital: 100, cash: 100, realizedPnl: 0, positions: {}, trades: [] };

describe("paper ledger", () => {
  it("buys shares at the actual paper fill and realizes pnl when trimming", () => {
    const bought = applyPaperTrade(empty, { tokenId: "yes", side: "buy", shares: 100, price: 0.021, label: "BTC 72k Yes" });
    expect(bought.cash).toBeCloseTo(97.9);
    expect(bought.positions.yes.shares).toBe(100);
    const trimmed = applyPaperTrade(bought, { tokenId: "yes", side: "sell", shares: 40, price: 0.05, label: "BTC 72k Yes" });
    expect(trimmed.positions.yes.shares).toBe(60);
    expect(trimmed.realizedPnl).toBeCloseTo(1.16);
    expect(markPortfolio(trimmed, { yes: 0.05 }).equity).toBeCloseTo(102.9);
  });

  it("rejects a sell larger than the paper position", () => {
    expect(() => applyPaperTrade(empty, { tokenId: "yes", side: "sell", shares: 1, price: 0.5, label: "Yes" })).toThrow(/insufficient/i);
  });
});
