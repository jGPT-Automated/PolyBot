import type { Asset, BookSide, CurveQuote, NormalizedEvent } from "./types";

const GAMMA_ORIGIN = "https://gamma-api.polymarket.com";
const CLOB_ORIGIN = "https://clob.polymarket.com";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return typeof value === "object" && value !== null ? value as UnknownRecord : {};
}

function parseArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function inferAsset(slug: string, title: string): Asset {
  return `${slug} ${title}`.toLowerCase().includes("ethereum") ? "ETH" : "BTC";
}

function extractStrike(market: UnknownRecord): number | null {
  const candidates = [market.groupItemTitle, market.question, market.title];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const match = candidate.replaceAll(",", "").match(/\$?([0-9]{2,7}(?:\.\d+)?)/);
    if (match) return Number(match[1]);
  }
  return null;
}

export function extractEventSlug(value: string): string {
  const trimmed = value.trim();
  if (!trimmed.includes("/")) return trimmed;
  const url = new URL(trimmed);
  if (url.hostname !== "polymarket.com" && url.hostname !== "www.polymarket.com") throw new Error("Only polymarket.com event URLs are supported.");
  const match = url.pathname.match(/^\/event\/([^/]+)\/?$/);
  if (!match) throw new Error("Expected a Polymarket /event/{slug} URL.");
  return decodeURIComponent(match[1]);
}

export function normalizeGammaEvent(input: unknown): NormalizedEvent {
  const event = asRecord(input);
  const slug = String(event.slug ?? "");
  const title = String(event.title ?? slug);
  const expiry = String(event.endDate ?? event.end_date ?? "");
  const asset = inferAsset(slug, title);
  const markets = (Array.isArray(event.markets) ? event.markets : [])
    .map(asRecord)
    .map((market) => {
      const tokenIds = parseArray(market.clobTokenIds ?? market.clob_token_ids).map(String);
      const outcomes = parseArray(market.outcomes).map(String);
      const outcomePrices = parseArray(market.outcomePrices ?? market.outcome_prices).map(numberOrNull);
      const yesIndex = Math.max(0, outcomes.findIndex((outcome) => outcome.toLowerCase() === "yes"));
      const noIndex = outcomes.findIndex((outcome) => outcome.toLowerCase() === "no");
      const strike = extractStrike(market);
      if (strike === null || tokenIds.length < 2) return null;
      return {
        id: String(market.id ?? market.conditionId ?? `${slug}:${strike}`),
        question: String(market.question ?? `${title} ${strike}`),
        eventSlug: slug,
        asset,
        strike,
        expiry: String(market.endDate ?? market.end_date ?? expiry),
        yesTokenId: tokenIds[yesIndex] ?? tokenIds[0],
        noTokenId: tokenIds[noIndex >= 0 ? noIndex : 1] ?? tokenIds[1],
        indicativeYes: outcomePrices[yesIndex] ?? null,
        indicativeNo: outcomePrices[noIndex >= 0 ? noIndex : 1] ?? null,
      };
    })
    .filter((market): market is NonNullable<typeof market> => market !== null);

  return { id: String(event.id ?? slug), slug, title, asset, expiry, markets };
}

export function normalizeBook(input: unknown): BookSide {
  const book = asRecord(input);
  const levels = (value: unknown) => (Array.isArray(value) ? value : []).map(asRecord).map((level) => ({
    price: numberOrNull(level.price),
    size: numberOrNull(level.size) ?? 0,
  })).filter((level): level is { price: number; size: number } => level.price !== null);
  const bids = levels(book.bids).sort((a, b) => b.price - a.price);
  const asks = levels(book.asks).sort((a, b) => a.price - b.price);
  const bid = bids[0]?.price ?? null;
  const ask = asks[0]?.price ?? null;
  return {
    bid,
    ask,
    midpoint: bid !== null && ask !== null ? (bid + ask) / 2 : bid ?? ask,
    spread: bid !== null && ask !== null ? ask - bid : null,
    bidDepth: bids[0]?.size ?? 0,
    askDepth: asks[0]?.size ?? 0,
  };
}

async function fetchJson(url: string, timeoutMs = 8_000): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`Market data request failed (${response.status}).`);
  return response.json() as Promise<unknown>;
}

export async function fetchEvent(slugOrUrl: string): Promise<NormalizedEvent> {
  const slug = extractEventSlug(slugOrUrl);
  const payload = await fetchJson(`${GAMMA_ORIGIN}/events?slug=${encodeURIComponent(slug)}`);
  const item = Array.isArray(payload) ? payload[0] : payload;
  if (!item) throw new Error(`No event found for ${slug}.`);
  return normalizeGammaEvent(item);
}

export async function fetchBook(tokenId: string): Promise<BookSide> {
  if (!/^\d+$/.test(tokenId)) throw new Error("Invalid CLOB token id.");
  return normalizeBook(await fetchJson(`${CLOB_ORIGIN}/book?token_id=${encodeURIComponent(tokenId)}`));
}

export async function fetchCurveQuote(market: NormalizedEvent["markets"][number]): Promise<CurveQuote> {
  const [yes, no] = await Promise.all([fetchBook(market.yesTokenId), fetchBook(market.noTokenId)]);
  return {
    id: `${market.eventSlug}:${market.id}`,
    eventSlug: market.eventSlug,
    marketId: market.id,
    asset: market.asset,
    strike: market.strike,
    expiry: market.expiry,
    yesTokenId: market.yesTokenId,
    noTokenId: market.noTokenId,
    yes,
    no,
    fetchedAt: new Date().toISOString(),
  };
}
