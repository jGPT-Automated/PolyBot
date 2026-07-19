export type Asset = "BTC" | "ETH";

export type BookSide = {
  bid: number | null;
  ask: number | null;
  midpoint: number | null;
  spread: number | null;
  bidDepth: number;
  askDepth: number;
};

export type CurveQuote = {
  id: string;
  eventSlug: string;
  marketId: string;
  asset: Asset;
  strike: number;
  expiry: string;
  yesTokenId: string;
  noTokenId: string;
  yes: BookSide;
  no: BookSide;
  fetchedAt: string;
};

export type NormalizedMarket = {
  id: string;
  question: string;
  eventSlug: string;
  asset: Asset;
  strike: number;
  expiry: string;
  yesTokenId: string;
  noTokenId: string;
  indicativeYes: number | null;
  indicativeNo: number | null;
};

export type NormalizedEvent = {
  id: string;
  slug: string;
  title: string;
  asset: Asset;
  expiry: string;
  markets: NormalizedMarket[];
};

export type QuoteMetrics = {
  yesBuyPrice: number | null;
  noBuyPrice: number | null;
  pairedAskCost: number | null;
  pairedBidValue: number | null;
  distancePercent: number;
  timeToExpiryDays: number;
  modelProbability: number;
  yesEdge: number | null;
  noEdge: number | null;
  modelThetaPerDay: number;
};

export type CurveFlag = {
  type: "strike-monotonicity" | "calendar-inversion" | "paired-cost" | "wide-spread";
  severity: "info" | "warning";
  message: string;
  quoteIds: string[];
};

export type CurveSnapshot = {
  id: string;
  capturedAt: string;
  spot: Record<Asset, number>;
  quotes: CurveQuote[];
};

export type PaperTradeInput = {
  tokenId: string;
  side: "buy" | "sell";
  shares: number;
  price: number;
  label: string;
};

export type PaperTrade = PaperTradeInput & { id: string; createdAt: string; realizedPnl: number };

export type PaperPosition = { tokenId: string; label: string; shares: number; averagePrice: number };

export type PaperPortfolio = {
  initialCapital: number;
  cash: number;
  realizedPnl: number;
  positions: Record<string, PaperPosition>;
  trades: PaperTrade[];
};

export type MarkedPortfolio = PaperPortfolio & {
  marketValue: number;
  equity: number;
  unrealizedPnl: number;
  totalPnl: number;
};
