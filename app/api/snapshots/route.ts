import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { snapshotRequestSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const snapshot = snapshotRequestSchema.parse(await request.json());
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ stored: false, reason: "supabase-not-configured" }, { status: 503 });

    const { error: setError } = await supabase.from("snapshot_sets").insert({
      id: snapshot.id,
      captured_at: snapshot.capturedAt,
      btc_spot: snapshot.spot.BTC,
      eth_spot: snapshot.spot.ETH,
    });
    if (setError) throw setError;
    const rows = snapshot.quotes.map((quote) => ({
      snapshot_id: snapshot.id,
      quote_id: quote.id,
      event_slug: quote.eventSlug,
      market_id: quote.marketId,
      asset: quote.asset,
      strike: quote.strike,
      expiry: quote.expiry,
      yes_token_id: quote.yesTokenId,
      no_token_id: quote.noTokenId,
      yes_bid: quote.yes.bid,
      yes_ask: quote.yes.ask,
      no_bid: quote.no.bid,
      no_ask: quote.no.ask,
      fetched_at: quote.fetchedAt,
    }));
    const { error: quoteError } = await supabase.from("snapshot_quotes").insert(rows);
    if (quoteError) throw quoteError;
    return NextResponse.json({ stored: true, destination: "supabase" });
  } catch (error) {
    return NextResponse.json({ stored: false, error: error instanceof Error ? error.message : "Snapshot failed." }, { status: 400 });
  }
}
