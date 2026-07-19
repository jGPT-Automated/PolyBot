# PolyBot Agent Setup

Give this file to a developer or coding agent working in the repository. It records the product contract, architecture, setup, and safety boundaries needed to run or extend the app without rediscovering them.

## Mission

PolyBot Curve Lab compares Polymarket above/below crypto contracts across strikes and expiries. Its job is to make executable YES/NO books, target confidence, distance, time, model theta, paired cost, and obvious curve inconsistencies visible in one place. Phase 1 is live-data + paper execution only.

Do not add authenticated Polymarket trading until the owner explicitly starts a separate live-trading phase and approves risk limits, key custody, order signing, geographic eligibility, and kill-switch behavior.

## Stack

- Next.js 16 App Router, React 19, TypeScript.
- Route handlers proxy and normalize external market data.
- Plain CSS design system in `app/globals.css`.
- Vitest unit tests.
- Optional Supabase persistence, server-only.
- Vercel deployment target.

## First run

```bash
npm install
cp .env.example .env.local
npm test
npm run typecheck
npm run lint
npm run dev
```

Open `http://localhost:3000`.

The app must operate without environment variables. Without Supabase it stores snapshots in IndexedDB. Without `DASHBOARD_ACCESS_TOKEN` it is unprotected, which is convenient locally but not recommended for a private deployment.

## Environment variables

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `DASHBOARD_ACCESS_TOKEN` | No | Server only | Enables the private login screen and signed HttpOnly session. |
| `SUPABASE_URL` | No | Server only | Supabase project endpoint. |
| `SUPABASE_SECRET_KEY` | No | Server only | Inserts private snapshot rows while RLS blocks browser access. |

Never add `NEXT_PUBLIC_` to any secret and never log it. Use current Supabase secret keys (`sb_secret_...`), not deprecated legacy examples.

## Important files

| Area | File |
| --- | --- |
| Dashboard UI and live state | `components/dashboard.tsx` |
| Visual design system | `app/globals.css` |
| Gamma/CLOB adapters | `lib/polymarket.ts` |
| Confidence and curve flags | `lib/analytics.ts` |
| Paper accounting | `lib/paper.ts` |
| IndexedDB and local ledger | `lib/client-store.ts` |
| Snapshot serialization | `lib/snapshot.ts` |
| Request boundaries | `lib/validation.ts` |
| Signed private session | `lib/auth.ts`, `proxy.ts`, `app/api/session/route.ts` |
| Market route | `app/api/markets/route.ts` |
| Supabase route | `app/api/snapshots/route.ts` |
| Database migration | `supabase/migrations/20260719000000_curve_snapshots.sql` |
| Unit tests | `tests/*.test.ts` |

## Market-data rules

1. Extract the URL segment after `/event/`; never fetch an arbitrary caller-supplied origin.
2. Resolve the event with `https://gamma-api.polymarket.com/events?slug=...`.
3. Treat `clobTokenIds` as opaque strings. Never cast token IDs to JavaScript numbers.
4. Map the outcome names to token IDs. For binary markets, fetch the YES token book and NO token book separately.
5. CLOB top bid is the highest bid; top ask is the lowest ask. Do not trust array ordering.
6. Use asks for paper buys and bids for paper sells/trims. A chart probability or Gamma `outcomePrices` is only a fallback display when a book request fails.
7. The browser Coinbase feed is `wss://advanced-trade-ws.coinbase.com`, public ticker channel, products `BTC-USD` and `ETH-USD`.
8. Preserve source timestamps and show stale/unavailable data honestly.

## Analytics contract

The model probability is:

```text
P(S_T > K) = 1 - Φ((ln(K/S) + 0.5 σ²T) / (σ√T))
```

It deliberately uses a zero-drift lognormal lens. It is not claimed to be fair value. `calculateQuoteMetrics` owns distance, time, paired asks/bids, edge, and finite-difference model theta. `detectCurveFlags` owns:

- strike monotonicity: a higher strike should not cost more than a lower strike at the same expiry;
- calendar inversion: a later-expiry YES should not be materially cheaper than the same strike earlier;
- paired cost: YES + NO asks below the configured tolerance;
- wide spread: low-confidence display warning.

Add or change analytics with a failing unit test first.

## Snapshot behavior

`Capture now` creates one `CurveSnapshot` containing both live spots and every current quote. It always attempts IndexedDB first, then POSTs to `/api/snapshots`. A `503` with `supabase-not-configured` is expected and should remain a successful local user flow.

Supabase uses `snapshot_sets` plus `snapshot_quotes`. RLS is enabled with no anon/authenticated policies. Only the server-side secret key may write in v1.

## Paper ledger rules

- Initial capital is user-controlled.
- Buy cash flow = shares × executable ask.
- Sell cash flow = shares × executable bid.
- Weighted average cost is used for the remaining position.
- A trim cannot exceed held shares.
- Realized P&L is booked on each trim; equity = cash + marked position value.
- Paper positions are stored locally and must remain visibly labeled PAPER.

Do not silently add fees. If fee support is added, record fee source and fee amount per fill and test its effect on cash and P&L.

## Adding or changing events

The defaults live in `DEFAULT_EVENTS` in `components/dashboard.tsx`. A user may paste up to eight event URLs at runtime. The current defaults are:

```text
https://polymarket.com/event/bitcoin-above-on-july-21-2026
https://polymarket.com/event/bitcoin-above-on-july-23-2026
https://polymarket.com/event/ethereum-above-on-july-20-2026
```

Do not hardcode token IDs; rotating events and new strikes must resolve through Gamma.

## Verification before every push

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

Then manually verify:

1. The default events resolve and rows appear without entering a token ID.
2. BTC and ETH spot turn live.
3. YES and NO show distinct executable books.
4. Asset tabs and Matrix/Analytics tabs work.
5. Clicking a quote opens the paper ticket; buy changes cash/shares and trim uses the bid.
6. Snapshot count increments without Supabase.
7. JSON and CSV export download current data.
8. With Supabase configured, both tables receive one coherent snapshot set.
9. With `DASHBOARD_ACCESS_TOKEN` set, `/` redirects to `/login`, a valid token unlocks, and an invalid token does not.
10. Desktop and mobile layouts do not clip primary controls.

## Phase 2: webhook / Pine signal engine

Implement Phase 2 behind a distinct signal-ingestion boundary. A suggested design is:

```text
TradingView alert → signed `/api/webhooks/tradingview` → normalized futures signal
→ charge-up/deviation state machine → candidate ranking → PAPER intent
```

Minimum requirements before coding:

- HMAC or strong shared-secret verification and replay protection.
- Timestamped symbol/timeframe/action schema validated with Zod.
- Explicit futures leader symbol and session calendar.
- Backtestable state machine for leader flip, BTC confirmation, alt lag, and invalidation.
- Maximum capital per event/outcome, maximum aggregate risk, stale-signal cutoff, cool-down, and kill switch.
- Paper-only default. No live execution path hidden behind a UI toggle.
- Historical snapshots sufficient to audit every signal and simulated fill.

Keep signal confidence separate from Polymarket contract confidence. A strong directional signal can still be a poor trade if ask, spread, fee, distance, or time makes expected value unattractive.
