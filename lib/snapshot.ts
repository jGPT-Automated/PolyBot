import type { CurveSnapshot } from "./types";

function csvValue(value: string | number | null): string {
  if (value === null) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function snapshotToCsv(snapshot: CurveSnapshot): string {
  const header = ["captured_at", "asset", "event_slug", "strike", "expiry", "spot", "yes_bid", "yes_ask", "no_bid", "no_ask", "yes_token_id", "no_token_id"];
  const rows = snapshot.quotes.map((quote) => [
    snapshot.capturedAt,
    quote.asset,
    quote.eventSlug,
    quote.strike,
    quote.expiry,
    snapshot.spot[quote.asset],
    quote.yes.bid,
    quote.yes.ask,
    quote.no.bid,
    quote.no.ask,
    quote.yesTokenId,
    quote.noTokenId,
  ].map(csvValue).join(","));
  return [header.join(","), ...rows].join("\n");
}

export function snapshotToJson(snapshot: CurveSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}
