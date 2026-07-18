# Polymarket Curve Dashboard — Phase 1 Design

**Date:** 2026-07-18  
**Repository:** `jGPT-Automated/PolyBot`  
**Status:** Approved inline; pending review of this written specification

## 1. Summary

Build a private, single-user Next.js dashboard for comparing Polymarket multi-strike crypto contracts across expiries. The dashboard will normalize every strike and both Yes/No outcome books, expose executable prices rather than only headline percentages, calculate transparent probability/curve metrics, capture full-curve snapshots, and maintain a paper portfolio.

The application will deploy to Vercel. It will work immediately without Supabase by retaining snapshots locally, and will automatically use server-side Supabase persistence when the required Vercel environment variables are configured. No wallet connection, signature, allowance, authenticated Polymarket trading client, or live order submission is in Phase 1.

Phase 2 is a separate capability: TradingView Pine signals, webhook ingestion, the futures/BTC “charge-up” state machine, and signal-driven paper allocation.

## 2. Goals

1. Compare the same strike across multiple expiration dates.
2. Compare Yes and No executable bid/ask prices for every market.
3. Make time value, distance, liquidity, spreads, fees, and curve shape visible.
4. Distinguish normal time premium from genuine curve inconsistencies.
5. Show market-implied and model-estimated confidence separately.
6. Record complete, reproducible snapshots with one button.
7. Track paper entries, inventory, average cost, realized P&L, and marked value.
8. Remain usable before Supabase is connected.
9. Keep all secrets server-side and the public GitHub repository secret-free.

## 3. Non-goals

- Live Polymarket order placement.
- Wallet connection or private-key handling.
- Claiming any calculated metric is a guaranteed probability or trade recommendation.
- Automated TradingView signals or webhook-triggered allocation in Phase 1.
- High-frequency execution.
- Multi-user collaboration, billing, or social features.
- Treating every calendar difference as arbitrage.

## 4. Recommended Architecture

### Application

- Next.js App Router
- TypeScript
- Vercel deployment
- Server route handlers for external API normalization and Supabase writes
- Client components for the interactive comparison matrix, local snapshots, filters, and paper ledger

### External data

- Polymarket Gamma API for event/market discovery and metadata.
- Polymarket public CLOB API for the live order book of each Yes and No token.
- Binance public spot data for the primary underlying mark because the supplied markets resolve from Binance BTC/USDT or ETH/USDT.
- Coinbase public market data may be shown as a secondary reference, but it must never replace the documented resolution source.

### Persistence

- Local-first snapshot storage in IndexedDB when Supabase is not configured.
- Server-only Supabase writes and reads after `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are configured in Vercel.
- No Supabase secret or service credential may be exposed through a `NEXT_PUBLIC_` variable.
- SQL migrations are committed to the repository.
- Tables in exposed schemas have RLS enabled. Phase 1 creates no anonymous browser policies because all database access goes through authenticated application routes.

## 5. Market Resolution and Normalization

The user can paste one or more Polymarket event URLs or slugs. For each event, the server:

1. Extracts the event slug.
2. Loads the event from Gamma.
3. Reads every child market.
4. Parses the strike from `groupItemTitle`.
5. Parses `outcomes`, `outcomePrices`, and `clobTokenIds` by index.
6. Fetches the public CLOB book independently for the Yes token and the No token.
7. Normalizes numeric strings to decimals.
8. records the documented settlement time, resolution source, tick size, minimum order size, fee schedule, liquidity, and volume.
9. Rejects or flags markets whose outcome and token arrays do not align.

A quote row is keyed by `event_slug + market_id + outcome`. Token IDs are opaque strings and must never be converted to JavaScript numbers.

## 6. Executable Price Definitions

For each outcome:

- **Bid:** highest resting bid from that outcome token’s CLOB book.
- **Ask:** lowest resting ask from that outcome token’s CLOB book.
- **Midpoint:** `(bid + ask) / 2` only when both sides exist.
- **Fallback mark:** last trade when a two-sided midpoint is unavailable.
- **Spread:** `ask - bid`.
- **Top depth:** displayed shares resting at best bid and best ask.
- **All-in buy:** ask plus the explicit fee estimate.
- **All-in exit:** bid minus the explicit fee estimate.

The UI must not label a Gamma headline probability as an executable price.

## 7. Comparison Metrics

### Core metrics

- **Spot distance:** `strike / spot - 1`.
- **Absolute target move:** `strike - spot`.
- **Time remaining:** exact duration from the current timestamp to the documented settlement timestamp.
- **Market confidence:** midpoint expressed as a percentage; ask is displayed alongside it.
- **Paired ask cost:** `Yes ask + No ask`.
- **Paired bid value:** `Yes bid + No bid`.
- **Liquidity score:** transparent composite of spread, top depth, and event/market volume.

### Model confidence

Version 1 uses a transparent terminal-price model rather than an opaque AI score:

- Calculate realized volatility from public underlying returns.
- Use a zero-drift lognormal baseline.
- Compute the probability that terminal spot exceeds the strike at the exact expiry.
- Show volatility input, lookback, data source, and timestamp.
- Keep futures/BTC direction signals separate; Phase 1 must not silently blend a discretionary regime score into model probability.

For spot `S`, strike `K`, annualized realized volatility `sigma`, and years to expiry `T`, the baseline is:

`P(S_T > K) = 1 - Phi((ln(K/S) + 0.5 * sigma^2 * T) / (sigma * sqrt(T)))`

The implementation must handle `T <= 0`, missing price history, and near-zero volatility without producing misleading output.

### Edge

- **Yes edge:** `model_probability - all_in_yes_buy`.
- **No edge:** `(1 - model_probability) - all_in_no_buy`.

Market confidence, model confidence, and edge are separate columns.

### Time and theta metrics

Prediction shares are binary claims, not standard options. The dashboard therefore uses explicit proxy labels:

- **Calendar premium:** later-expiry midpoint minus earlier-expiry midpoint at the same strike.
- **Calendar slope/day:** calendar premium divided by expiry-day difference.
- **Observed theta proxy:** change in the same token’s midpoint between snapshots, normalized to 24 hours.
- **Model theta/day:** finite difference in model probability after reducing time remaining by one day while holding spot and volatility constant.

The UI must never call a single cross-expiry difference “true theta.”

## 8. Curve Integrity and Opportunity Flags

### Same-expiry strike monotonicity

For the same underlying, settlement source, and timestamp, the probability of finishing above a higher strike should not exceed the probability of finishing above a lower strike. Flag:

- midpoint monotonicity violations;
- stronger executable-band violations where a higher-strike bid exceeds a lower-strike ask after costs.

### Calendar comparison

Flag a **calendar inversion** when a later-expiry probability is below an earlier-expiry probability for the same strike beyond a configurable spread/cost tolerance. Label it as a comparison signal, not guaranteed arbitrage, because contracts settle at different times and the underlying distribution can change.

### Paired outcome checks

Flag:

- `Yes ask + No ask < 1` after estimated costs;
- `Yes bid + No bid > 1` after estimated costs;
- stale or one-sided books;
- abnormally wide spreads;
- quote timestamps outside the freshness threshold.

## 9. User Interface

### Main dashboard

- Header with BTC and ETH resolution-source spot marks, freshness, and connection state.
- Event URL manager with the three supplied events preloaded as examples:
  - Bitcoin above ___ on July 21, 2026
  - Bitcoin above ___ on July 23, 2026
  - Ethereum above ___ on July 20, 2026
- Asset tabs and expiry filters.
- Strike-by-expiry matrix.
- Toggle between Yes, No, paired, probability, edge, and liquidity views.
- Sortable comparison table with sticky strike/expiry headers.
- Visual badges for calendar inversion, strike violation, wide spread, stale quote, and model disagreement.
- Expandable row showing both full CLOB top levels and market metadata.
- No green/red “opportunity” treatment without a tooltip explaining the exact rule.

### Snapshot experience

The **Snapshot curve** button:

1. Freezes one coherent capture timestamp.
2. Refreshes all selected event metadata, both outcome books, and underlying marks.
3. Rejects a partial server snapshot or explicitly marks incomplete rows.
4. Saves to Supabase when configured.
5. Otherwise saves to IndexedDB.
6. Shows capture ID, timestamp, number of events/markets/outcomes, and storage destination.
7. Provides JSON and CSV export.

### Paper ledger

- Add a paper fill from any Yes/No row at bid, midpoint, ask, or custom price.
- Require quantity and timestamp.
- Record source quote/snapshot when available.
- Track cash, shares, weighted average entry, realized P&L, marked value, and expiry.
- Never imply a paper fill was executed on Polymarket.
- Preserve the previously discussed example as documentation, not fabricated execution: 100 BTC Daily Up shares at 2.1 cents for $2.10 total, only when the user explicitly adds or confirms it.

## 10. Snapshot Data Model

### `snapshot_sets`

- `id uuid primary key`
- `captured_at timestamptz not null`
- `storage_version integer not null`
- `event_slugs text[] not null`
- `btc_spot numeric`
- `eth_spot numeric`
- `spot_source text not null`
- `quote_count integer not null`
- `completeness_status text not null`
- `metadata jsonb not null default '{}'`

### `snapshot_quotes`

- `id bigint generated always as identity primary key`
- `snapshot_id uuid references snapshot_sets(id) on delete cascade`
- `event_slug text not null`
- `market_id text not null`
- `market_slug text not null`
- `underlying text not null`
- `strike numeric not null`
- `expires_at timestamptz not null`
- `outcome text not null check (outcome in ('Yes','No'))`
- `token_id text not null`
- `bid numeric`
- `ask numeric`
- `midpoint numeric`
- `last_trade numeric`
- `spread numeric`
- `best_bid_size numeric`
- `best_ask_size numeric`
- `volume numeric`
- `liquidity numeric`
- `tick_size numeric`
- `fee_schedule jsonb`
- `source_timestamp timestamptz`
- unique constraint on `(snapshot_id, market_id, outcome)`

### Paper ledger tables

`paper_accounts`, `paper_fills`, and `paper_positions` store cash configuration and immutable fill events. Positions are derived from fills or updated transactionally. The implementation must never allow a simulated sell to exceed simulated inventory.

## 11. Access and Security

Phase 1 is private single-user:

- Vercel route middleware protects dashboard and write routes with a server-side access token and secure HttpOnly session cookie.
- Supabase secret credentials exist only in server runtime environment variables.
- Repository contains only `.env.example` names and setup instructions.
- Snapshot inputs are validated server-side.
- Event URLs are restricted to expected Polymarket/Gamma hosts and slugs to prevent SSRF.
- API responses have request timeouts, size limits, and explicit cache/freshness behavior.
- RLS is enabled on all public tables with no `anon` or `authenticated` policies in Phase 1.
- Migrations use current Supabase key terminology and do not depend on legacy `anon` or `service_role` variables.

## 12. Failure Handling

- A failed event does not corrupt successful event state.
- Live view may show partial data with per-row errors.
- A persisted snapshot is either complete or explicitly saved as incomplete with failed row metadata.
- Stale prices remain visible but are clearly labeled.
- Missing Supabase configuration falls back to local storage without throwing.
- Rate limits use exponential backoff with a bounded retry count.
- Token/outcome mismatches stop that market from entering calculations.
- Model confidence is unavailable rather than guessed when required inputs are missing.

## 13. Testing

### Unit tests

- URL/slug parsing.
- outcome/token alignment.
- numeric normalization.
- bid/ask/midpoint selection.
- distance and expiry calculations.
- lognormal probability edge cases.
- calendar premium and theta proxy.
- strike monotonicity and paired-outcome flags.
- paper fill accounting and no-short constraint.

### Integration tests

- Gamma event normalization fixture.
- both Yes and No CLOB book fixtures.
- snapshot atomicity and incomplete-capture behavior.
- local fallback without Supabase.
- server persistence with a test database adapter.
- secret-free browser bundle.

### UI tests

- add/remove events;
- switch assets/expiries/outcomes;
- compare the same strike across dates;
- save/export a snapshot;
- add a paper fill;
- responsive table behavior;
- keyboard navigation and accessible status messages.

## 14. Deployment and Setup

The repository will include:

- `README.md`
- `AGENT_SETUP.md`
- `.env.example`
- Supabase migrations
- Vercel-compatible Next.js configuration
- setup steps for importing the GitHub repo into Vercel
- environment variable checklist
- Supabase connection and verification steps
- troubleshooting for public Polymarket API failures

Required Vercel variables after Supabase is connected:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `DASHBOARD_ACCESS_TOKEN`

No secret values are committed.

## 15. Acceptance Criteria

Phase 1 is complete when:

1. The application runs locally and builds for Vercel.
2. The three supplied events load from public data.
3. Every market displays distinct Yes and No executable books.
4. Same strikes can be compared across BTC expiries.
5. Confidence, distance, calendar, theta-proxy, spread, liquidity, and edge metrics show definitions.
6. Curve flags are deterministic and tested.
7. Snapshot works locally without Supabase.
8. Snapshot persists server-side when Supabase variables are present.
9. JSON/CSV export works.
10. Paper entries update cash, inventory, average entry, and P&L without live orders.
11. No credential appears in source or browser output.
12. Documentation enables a developer or IDE agent to configure Vercel and Supabase.

## 16. Phase 2 Boundary

After Phase 1 is accepted, a separate design will add:

- Pine Script v6 indicator/strategy;
- TradingView JSON webhook receiver;
- idempotent signal persistence;
- futures hold, crypto charge-up, BTC reclaim, confirmation, and invalidation states;
- direction and expansion scores;
- staged paper allocation;
- signal audit trail and replay.

Phase 2 must consume the Phase 1 normalized market and paper-ledger interfaces rather than bypassing them.
