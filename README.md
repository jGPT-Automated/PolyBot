# PolyBot Curve Lab

PolyBot is a Vercel-ready, read-only Polymarket research dashboard. Paste one or more `polymarket.com/event/...` URLs and it resolves every strike, fetches the separate YES and NO CLOB books, streams BTC/ETH spot from Coinbase, compares prices across expiries, flags structural curve anomalies, and lets you paper trade the executable bid/ask.

Phase 1 never sends a live order. All trading controls are explicitly labeled **PAPER**.

## What works

- Live Polymarket discovery through the public Gamma API.
- Separate executable YES and NO bids/asks from the public CLOB API.
- Coinbase Advanced Trade public WebSocket for BTC-USD and ETH-USD spot.
- Strike × expiry matrix plus detailed confidence, edge, distance, paired-cost, and model-theta columns.
- Calendar-inversion, strike-monotonicity, paired-cost, and wide-spread flags.
- Snapshot button with IndexedDB fallback; automatic Supabase persistence when configured.
- JSON and CSV export.
- Local paper ledger with initial capital, buys at ask, trims at bid, realized/unrealized P&L, and marked equity.
- Optional single-user access token enforced with a signed HttpOnly cookie.

## Run locally

Requirements: Node.js 22+ and npm.

```bash
git clone https://github.com/jGPT-Automated/PolyBot.git
cd PolyBot
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app works immediately without API keys. The three requested events are preloaded and refresh every 15 seconds.

Run the full verification suite:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Deploy to Vercel

1. In Vercel, choose **Add New → Project**.
2. Import `jGPT-Automated/PolyBot`.
3. Keep the detected framework as **Next.js** and all build defaults.
4. Optional but recommended: add `DASHBOARD_ACCESS_TOKEN` under Project Settings → Environment Variables.
5. Click **Deploy**.

No Polymarket or Coinbase credentials are required for read-only live data.

## Enable Supabase snapshots

1. Create a Supabase project.
2. Open the Supabase SQL editor.
3. Run [`supabase/migrations/20260719000000_curve_snapshots.sql`](supabase/migrations/20260719000000_curve_snapshots.sql).
4. In Supabase Project Settings → API, copy the project URL and a current secret key.
5. Add these server-side variables in Vercel:

```text
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

6. Redeploy. The existing Snapshot button will now save to both IndexedDB and Supabase.

Never prefix the secret with `NEXT_PUBLIC_`, never commit it, and do not create browser policies for these tables. Row Level Security is enabled and intentionally has no anon policies.

## How prices and metrics are interpreted

- **YES ask / NO ask**: executable paper buy prices from each outcome token’s book.
- **YES bid / NO bid**: executable paper trim prices.
- **Market confidence**: the outcome price, not a guarantee or an objective probability.
- **Model confidence**: a zero-drift lognormal estimate using current spot, strike, time, and the volatility slider.
- **Edge at ask**: model confidence minus executable YES ask.
- **Model theta/day**: the change in model confidence if one day passes with spot and volatility unchanged.
- **Paired cost**: YES ask + NO ask; spread and execution friction can make it exceed $1.
- **Calendar inversion**: a later-expiry YES is cheaper than the same strike at an earlier expiry.

These are research diagnostics. Thin books, fees, latency, resolution rules, and price-source differences can dominate a small apparent edge.

## Data sources

- [Polymarket API overview](https://docs.polymarket.com/api-reference/introduction)
- [Polymarket market discovery](https://docs.polymarket.com/market-data/fetching-markets)
- [Polymarket CLOB order book](https://docs.polymarket.com/api-reference/orderbook/get-order-book)
- [Coinbase WebSocket overview](https://docs.cdp.coinbase.com/advanced-trade/docs/ws-overview)

## Phase 2 boundary

The next phase can add a TradingView webhook/Pine strategy and futures-lead “charge-up” signal engine. Keep it separate from the verified curve and ledger modules; see [`AGENT_SETUP.md`](AGENT_SETUP.md).
