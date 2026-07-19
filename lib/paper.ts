import type { MarkedPortfolio, PaperPortfolio, PaperTradeInput } from "./types";

function assertTrade(input: PaperTradeInput): void {
  if (!Number.isFinite(input.shares) || input.shares <= 0) throw new Error("Shares must be positive.");
  if (!Number.isFinite(input.price) || input.price < 0 || input.price > 1) throw new Error("Price must be between 0 and 1.");
}

export function applyPaperTrade(portfolio: PaperPortfolio, input: PaperTradeInput): PaperPortfolio {
  assertTrade(input);
  const positions = { ...portfolio.positions };
  const current = positions[input.tokenId] ?? { tokenId: input.tokenId, label: input.label, shares: 0, averagePrice: 0 };
  let cash = portfolio.cash;
  let realizedPnl = portfolio.realizedPnl;
  let tradeRealizedPnl = 0;

  if (input.side === "buy") {
    const cost = input.shares * input.price;
    if (cost > cash + 1e-9) throw new Error("Insufficient paper cash.");
    const shares = current.shares + input.shares;
    positions[input.tokenId] = {
      ...current,
      label: input.label,
      shares,
      averagePrice: ((current.shares * current.averagePrice) + cost) / shares,
    };
    cash -= cost;
  } else {
    if (input.shares > current.shares + 1e-9) throw new Error("Insufficient paper position.");
    tradeRealizedPnl = input.shares * (input.price - current.averagePrice);
    realizedPnl += tradeRealizedPnl;
    cash += input.shares * input.price;
    positions[input.tokenId] = { ...current, shares: current.shares - input.shares };
  }

  const trade = {
    ...input,
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${portfolio.trades.length}`,
    createdAt: new Date().toISOString(),
    realizedPnl: tradeRealizedPnl,
  };
  return { ...portfolio, cash, realizedPnl, positions, trades: [...portfolio.trades, trade] };
}

export function markPortfolio(portfolio: PaperPortfolio, marks: Record<string, number>): MarkedPortfolio {
  const marketValue = Object.values(portfolio.positions).reduce((sum, position) => sum + position.shares * (marks[position.tokenId] ?? position.averagePrice), 0);
  const costBasis = Object.values(portfolio.positions).reduce((sum, position) => sum + position.shares * position.averagePrice, 0);
  const equity = portfolio.cash + marketValue;
  const unrealizedPnl = marketValue - costBasis;
  return { ...portfolio, marketValue, equity, unrealizedPnl, totalPnl: equity - portfolio.initialCapital };
}
