import type { CurveFlag, CurveQuote, QuoteMetrics } from "./types";

function erf(value: number): number {
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}

export function normalCdf(value: number): number {
  return 0.5 * (1 + erf(value / Math.SQRT2));
}

export function modelProbabilityAbove(spot: number, strike: number, years: number, annualVolatility: number): number {
  if (spot <= 0 || strike <= 0) return 0;
  if (years <= 0) return spot > strike ? 1 : 0;
  const sigmaRootT = Math.max(annualVolatility, 0.0001) * Math.sqrt(years);
  const z = (Math.log(strike / spot) + 0.5 * annualVolatility ** 2 * years) / sigmaRootT;
  return Math.min(1, Math.max(0, 1 - normalCdf(z)));
}

export function calculateQuoteMetrics(
  quote: CurveQuote,
  spot: number,
  annualVolatility: number,
  now = new Date(),
): QuoteMetrics {
  const milliseconds = new Date(quote.expiry).getTime() - now.getTime();
  const timeToExpiryDays = Math.max(0, milliseconds / 86_400_000);
  const years = timeToExpiryDays / 365;
  const modelProbability = modelProbabilityAbove(spot, quote.strike, years, annualVolatility);
  const tomorrowProbability = modelProbabilityAbove(spot, quote.strike, Math.max(0, years - 1 / 365), annualVolatility);
  const pairedAskCost = quote.yes.ask !== null && quote.no.ask !== null ? quote.yes.ask + quote.no.ask : null;
  const pairedBidValue = quote.yes.bid !== null && quote.no.bid !== null ? quote.yes.bid + quote.no.bid : null;

  return {
    yesBuyPrice: quote.yes.ask,
    noBuyPrice: quote.no.ask,
    pairedAskCost,
    pairedBidValue,
    distancePercent: ((quote.strike - spot) / spot) * 100,
    timeToExpiryDays,
    modelProbability,
    yesEdge: quote.yes.ask === null ? null : modelProbability - quote.yes.ask,
    noEdge: quote.no.ask === null ? null : (1 - modelProbability) - quote.no.ask,
    modelThetaPerDay: tomorrowProbability - modelProbability,
  };
}

export function detectCurveFlags(quotes: CurveQuote[]): CurveFlag[] {
  const flags: CurveFlag[] = [];
  const byExpiry = new Map<string, CurveQuote[]>();
  const byStrike = new Map<string, CurveQuote[]>();

  for (const quote of quotes) {
    const expiryKey = `${quote.asset}:${quote.expiry}`;
    const strikeKey = `${quote.asset}:${quote.strike}`;
    byExpiry.set(expiryKey, [...(byExpiry.get(expiryKey) ?? []), quote]);
    byStrike.set(strikeKey, [...(byStrike.get(strikeKey) ?? []), quote]);

    if (quote.yes.ask !== null && quote.no.ask !== null && quote.yes.ask + quote.no.ask < 0.995) {
      flags.push({
        type: "paired-cost",
        severity: "warning",
        message: `YES + NO asks total ${((quote.yes.ask + quote.no.ask) * 100).toFixed(1)}¢`,
        quoteIds: [quote.id],
      });
    }
    if ((quote.yes.spread ?? 0) > 0.08 || (quote.no.spread ?? 0) > 0.08) {
      flags.push({
        type: "wide-spread",
        severity: "info",
        message: "Wide executable spread; displayed probability is low-confidence.",
        quoteIds: [quote.id],
      });
    }
  }

  for (const group of byExpiry.values()) {
    const sorted = [...group].sort((a, b) => a.strike - b.strike);
    for (let index = 1; index < sorted.length; index += 1) {
      const lower = sorted[index - 1];
      const higher = sorted[index];
      if (lower.yes.ask !== null && higher.yes.ask !== null && higher.yes.ask > lower.yes.ask + 0.001) {
        flags.push({
          type: "strike-monotonicity",
          severity: "warning",
          message: `${higher.strike.toLocaleString()} YES costs more than ${lower.strike.toLocaleString()} YES at the same expiry.`,
          quoteIds: [lower.id, higher.id],
        });
      }
    }
  }

  for (const group of byStrike.values()) {
    const sorted = [...group].sort((a, b) => new Date(a.expiry).getTime() - new Date(b.expiry).getTime());
    for (let index = 1; index < sorted.length; index += 1) {
      const early = sorted[index - 1];
      const late = sorted[index];
      if (early.yes.ask !== null && late.yes.ask !== null && late.yes.ask < early.yes.ask - 0.001) {
        flags.push({
          type: "calendar-inversion",
          severity: "warning",
          message: `${late.strike.toLocaleString()} YES is cheaper at the later expiry.`,
          quoteIds: [early.id, late.id],
        });
      }
    }
  }

  return flags;
}
