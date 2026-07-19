import { NextResponse } from "next/server";
import { fetchCurveQuote, fetchEvent } from "@/lib/polymarket";
import { marketRequestSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export async function POST(request: Request) {
  try {
    const input = marketRequestSchema.parse(await request.json());
    const settledEvents = await Promise.allSettled(input.events.map(fetchEvent));
    const events = settledEvents.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const errors = settledEvents.flatMap((result, index) => result.status === "rejected"
      ? [{ event: input.events[index], message: result.reason instanceof Error ? result.reason.message : "Event failed." }]
      : []);
    const markets = events.flatMap((event) => event.markets);
    const settledQuotes = await mapWithConcurrency(markets, 8, async (market) => {
      try {
        return await fetchCurveQuote(market);
      } catch {
        return {
          id: `${market.eventSlug}:${market.id}`,
          eventSlug: market.eventSlug,
          marketId: market.id,
          asset: market.asset,
          strike: market.strike,
          expiry: market.expiry,
          yesTokenId: market.yesTokenId,
          noTokenId: market.noTokenId,
          yes: { bid: null, ask: market.indicativeYes, midpoint: market.indicativeYes, spread: null, bidDepth: 0, askDepth: 0 },
          no: { bid: null, ask: market.indicativeNo, midpoint: market.indicativeNo, spread: null, bidDepth: 0, askDepth: 0 },
          fetchedAt: new Date().toISOString(),
        };
      }
    });
    return NextResponse.json({ events, quotes: settledQuotes, errors, fetchedAt: new Date().toISOString() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid market request." }, { status: 400 });
  }
}
