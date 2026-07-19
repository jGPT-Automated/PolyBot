# Polymarket Curve Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and push a Vercel-deployable private dashboard that compares Polymarket Yes/No strike curves across expiries, calculates transparent confidence/theta/curve metrics, saves snapshots locally or to Supabase, and tracks paper positions.

**Architecture:** A Next.js App Router application uses server route handlers to resolve Gamma events, fetch both public CLOB outcome books, normalize Binance resolution-source spot data, and optionally persist full snapshots to Supabase. Pure TypeScript domain modules own analytics and paper accounting; client components own the interactive matrix, IndexedDB fallback, exports, and paper ledger.

**Tech Stack:** Next.js 16, React 19, TypeScript 5, Vitest, Testing Library, Zod, `@supabase/supabase-js`, Vercel, Supabase Postgres.

## Global Constraints

- No wallet connection, private key, authenticated Polymarket client, or live order submission.
- Token IDs remain opaque strings.
- Supabase secret keys remain server-only and never use a `NEXT_PUBLIC_` prefix.
- The app must build and remain useful without Supabase configured.
- Every public-schema Supabase table has RLS enabled and no anonymous policies in Phase 1.
- Binance is the primary underlying mark when the market resolution rules specify Binance.
- A Gamma headline probability is never labeled as an executable price.
- “Theta” labels must explicitly distinguish observed and model proxies.
- No secret values are committed.
- Node.js 22.13 or newer is required.

---

## File Map

- `app/page.tsx` — server-rendered application shell.
- `app/dashboard.tsx` — client orchestration and dashboard state.
- `app/api/markets/route.ts` — event URL input validation and live curve normalization.
- `app/api/snapshots/route.ts` — snapshot persistence/read API with Supabase/local-mode signaling.
- `app/api/session/route.ts` — private dashboard access-token session.
- `app/globals.css` — complete responsive visual system.
- `components/curve-matrix.tsx` — strike/expiry comparison surface.
- `components/event-manager.tsx` — Polymarket URL list.
- `components/metrics-strip.tsx` — live marks and summary metrics.
- `components/paper-ledger.tsx` — paper entry form and positions.
- `components/snapshot-panel.tsx` — capture/export/history controls.
- `lib/domain.ts` — shared normalized types.
- `lib/polymarket.ts` — Gamma/CLOB adapters.
- `lib/analytics.ts` — probabilities, theta proxies, edge, and curve flags.
- `lib/paper.ts` — immutable paper-fill accounting.
- `lib/snapshot.ts` — snapshot creation, CSV/JSON serialization, IndexedDB repository.
- `lib/supabase-server.ts` — optional server-only Supabase client.
- `lib/validation.ts` — URL, request, and environment schemas.
- `supabase/migrations/20260719000000_create_curve_snapshots.sql` — RLS-enabled persistence schema.
- `tests/*.test.ts` and `tests/*.test.tsx` — unit/integration/UI coverage.
- `README.md`, `AGENT_SETUP.md`, `.env.example` — operator/developer handoff.
- `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts` — reproducible Vercel project.

### Task 1: Scaffold the typed Next.js project and domain contracts

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.ts`
- Create: `eslint.config.mjs`
- Create: `vitest.config.ts`
- Create: `app/layout.tsx`
- Create: `lib/domain.ts`
- Test: `tests/domain.test.ts`

**Interfaces:**
- Produces: `Outcome`, `BookLevel`, `OutcomeQuote`, `NormalizedMarket`, `NormalizedEvent`, `CurveSnapshot`, `PaperFill`, and `PaperAccount`.

- [ ] **Step 1: Write the domain-shape test**

```ts
import { describe, expect, it } from "vitest";
import { quoteKey, type OutcomeQuote } from "@/lib/domain";

it("keys quotes by event, market and outcome", () => {
  const quote = { eventSlug: "btc-jul-21", marketId: "2922838", outcome: "Yes" } as OutcomeQuote;
  expect(quoteKey(quote)).toBe("btc-jul-21:2922838:Yes");
});
```

- [ ] **Step 2: Run `npm test -- tests/domain.test.ts` and verify failure because `lib/domain.ts` does not exist.**

- [ ] **Step 3: Create strict domain types and `quoteKey(quote: Pick<OutcomeQuote, "eventSlug" | "marketId" | "outcome">): string`.**

- [ ] **Step 4: Run the domain test and `npm run typecheck`; expect both to pass.**

- [ ] **Step 5: Commit with `feat: scaffold typed curve dashboard`.**

### Task 2: Normalize public Gamma events and both CLOB books

**Files:**
- Create: `lib/validation.ts`
- Create: `lib/polymarket.ts`
- Create: `app/api/markets/route.ts`
- Test: `tests/polymarket.test.ts`
- Test fixtures: `tests/fixtures/gamma-event.json`, `tests/fixtures/yes-book.json`, `tests/fixtures/no-book.json`

**Interfaces:**
- Consumes: domain types from Task 1.
- Produces: `parseEventSlug(input: string): string`, `normalizeGammaEvent(payload: unknown): EventSeed`, `normalizeBook(payload: unknown): NormalizedBook`, and `loadCurve(inputs: string[]): Promise<NormalizedEvent[]>`.

- [ ] **Step 1: Add failing tests for full URLs, slugs, disallowed hosts, opaque token preservation, outcome/token alignment, numeric conversion, and distinct Yes/No books.**

```ts
expect(parseEventSlug("https://polymarket.com/event/bitcoin-above-on-july-21-2026"))
  .toBe("bitcoin-above-on-july-21-2026");
expect(() => parseEventSlug("https://example.com/event/x")).toThrow("Polymarket");
expect(result.markets[0].quotes.Yes.tokenId).toMatch(/^\d{20,}$/);
expect(result.markets[0].quotes.No.tokenId).not.toBe(result.markets[0].quotes.Yes.tokenId);
```

- [ ] **Step 2: Run `npm test -- tests/polymarket.test.ts`; expect adapter failures.**

- [ ] **Step 3: Implement Zod-backed parsing, bounded fetch timeouts, Gamma normalization, and separate CLOB requests per token. Use `cache: "no-store"` for live books.**

- [ ] **Step 4: Implement `POST /api/markets` with body `{ events: string[] }`, maximum 12 events, per-event error isolation, and response `{ events, errors, capturedAt }`.**

- [ ] **Step 5: Run adapter tests, typecheck, and lint; expect pass.**

- [ ] **Step 6: Commit with `feat: normalize public Polymarket curves`.**

### Task 3: Add transparent probability, edge, theta, and curve analytics

**Files:**
- Create: `lib/analytics.ts`
- Test: `tests/analytics.test.ts`

**Interfaces:**
- Produces:
  - `normalCdf(x: number): number`
  - `terminalAboveProbability(input: ModelInput): number | null`
  - `calculateQuoteMetrics(input: QuoteMetricInput): QuoteMetrics`
  - `findStrikeViolations(markets: NormalizedMarket[]): CurveFlag[]`
  - `findCalendarFlags(events: NormalizedEvent[]): CurveFlag[]`
  - `observedThetaPerDay(older: OutcomeQuote, newer: OutcomeQuote): number | null`

- [ ] **Step 1: Write failing deterministic tests for ATM probability, zero time, zero volatility, Yes/No edge, calendar slope, midpoint selection, monotonicity violations, paired-price flags, and observed theta normalization.**

```ts
expect(terminalAboveProbability({ spot: 100, strike: 100, sigma: 0.5, years: 1 / 365 }))
  .toBeCloseTo(0.495, 2);
expect(observedThetaPerDay(
  { midpoint: 0.20, observedAt: "2026-07-18T00:00:00Z" },
  { midpoint: 0.16, observedAt: "2026-07-18T12:00:00Z" }
)).toBeCloseTo(-0.08, 8);
```

- [ ] **Step 2: Run analytics tests and verify failure.**

- [ ] **Step 3: Implement the zero-drift lognormal baseline, fee-aware edges, finite-difference model theta, and deterministic flags with human-readable explanations.**

- [ ] **Step 4: Run analytics tests, typecheck, and lint; expect pass.**

- [ ] **Step 5: Commit with `feat: add curve analytics and theta proxies`.**

### Task 4: Build local-first and Supabase snapshot persistence

**Files:**
- Create: `lib/snapshot.ts`
- Create: `lib/supabase-server.ts`
- Create: `app/api/snapshots/route.ts`
- Create: `supabase/migrations/20260719000000_create_curve_snapshots.sql`
- Test: `tests/snapshot.test.ts`

**Interfaces:**
- Produces:
  - `buildSnapshot(events, marks, failures): CurveSnapshot`
  - `snapshotToJson(snapshot): string`
  - `snapshotToCsv(snapshot): string`
  - `createSnapshotRepository(): SnapshotRepository`
  - server `POST /api/snapshots` and `GET /api/snapshots`.

- [ ] **Step 1: Write failing tests for deterministic row counts, incomplete status, CSV escaping, absent Supabase configuration, and database adapter transaction boundaries.**

- [ ] **Step 2: Run snapshot tests and verify failure.**

- [ ] **Step 3: Implement IndexedDB repository with an in-memory fallback for tests, JSON/CSV export, and a server adapter that returns `{ storage: "unconfigured" }` when environment variables are absent.**

- [ ] **Step 4: Write the SQL migration with `snapshot_sets` and `snapshot_quotes`, constraints, indexes, RLS enablement, revoked public access, and no anonymous policies.**

- [ ] **Step 5: Implement transactional Supabase insert ordering: insert set, insert all quote rows, delete set on quote failure, and return the capture ID.**

- [ ] **Step 6: Run snapshot tests, typecheck, lint, and scan the client bundle source for `SUPABASE_SECRET_KEY`; expect pass/no matches outside server/docs files.**

- [ ] **Step 7: Commit with `feat: persist complete curve snapshots`.**

### Task 5: Implement immutable paper accounting

**Files:**
- Create: `lib/paper.ts`
- Test: `tests/paper.test.ts`

**Interfaces:**
- Produces:
  - `applyPaperFill(account: PaperAccount, fill: PaperFill): PaperAccount`
  - `markPaperAccount(account: PaperAccount, marks: Record<string, number>): MarkedPaperAccount`
  - `createPaperFill(input: PaperFillInput): PaperFill`.

- [ ] **Step 1: Write failing tests for buys, weighted average entry, partial sells, realized P&L, mark-to-market value, insufficient cash, and no-short rejection.**

- [ ] **Step 2: Run paper tests and verify failure.**

- [ ] **Step 3: Implement immutable fill events and deterministic account reduction using four-decimal cash and share precision.**

- [ ] **Step 4: Run paper tests, typecheck, and lint; expect pass.**

- [ ] **Step 5: Commit with `feat: add paper portfolio accounting`.**

### Task 6: Build the comparison dashboard and interaction surfaces

**Files:**
- Create: `app/page.tsx`
- Create: `app/dashboard.tsx`
- Create: `components/event-manager.tsx`
- Create: `components/metrics-strip.tsx`
- Create: `components/curve-matrix.tsx`
- Create: `components/snapshot-panel.tsx`
- Create: `components/paper-ledger.tsx`
- Create: `app/globals.css`
- Test: `tests/dashboard.test.tsx`

**Interfaces:**
- Consumes: `POST /api/markets`, analytics functions, snapshot repository/export, and paper reducer.
- Produces: responsive single-route dashboard.

- [ ] **Step 1: Write failing UI tests that add the supplied BTC and ETH URLs, render same-strike expiry cells, switch Yes/No/paired views, show metric definitions, save a local snapshot, export CSV, and add a paper fill.**

- [ ] **Step 2: Run `npm test -- tests/dashboard.test.tsx`; expect missing component failures.**

- [ ] **Step 3: Implement the dark terminal dashboard with preloaded example events, accessible forms, sticky matrix headers, freshness states, expandable book details, curve flags, metric tooltips, and responsive card fallback.**

- [ ] **Step 4: Implement Snapshot Curve so one coherent capture is saved locally first and upgraded to server storage when configured. Display destination, capture ID, completeness, and row count.**

- [ ] **Step 5: Implement paper-fill actions from each quote row with explicit PAPER labels and no simulated exchange-fill language.**

- [ ] **Step 6: Run UI tests, full tests, typecheck, lint, and production build; expect pass.**

- [ ] **Step 7: Commit with `feat: build curve comparison workbench`.**

### Task 7: Add private access, server validation, and Vercel hardening

**Files:**
- Create: `middleware.ts`
- Create: `app/login/page.tsx`
- Create: `app/api/session/route.ts`
- Modify: `lib/validation.ts`
- Test: `tests/session.test.ts`

**Interfaces:**
- Produces: constant-time access-token verification, signed HttpOnly session cookie, and protected dashboard/write routes.

- [ ] **Step 1: Write failing tests for missing token, wrong token, valid token, secure cookie flags, open login/static routes, SSRF host rejection, and oversized event lists.**

- [ ] **Step 2: Run session tests and verify failure.**

- [ ] **Step 3: Implement `DASHBOARD_ACCESS_TOKEN` verification using Web Crypto, an HMAC-signed 24-hour cookie, and middleware route protection. If the variable is absent in development, show an explicit development-mode banner; fail closed in production.**

- [ ] **Step 4: Add timeout, payload-size, event-count, and allowed-host checks to every server input.**

- [ ] **Step 5: Run security tests, full tests, typecheck, lint, and build; expect pass.**

- [ ] **Step 6: Commit with `feat: protect private dashboard routes`.**

### Task 8: Complete Vercel/Supabase handoff and final verification

**Files:**
- Create: `.env.example`
- Create: `.gitignore`
- Create: `README.md`
- Create: `AGENT_SETUP.md`
- Create: `vercel.json`
- Modify: `package.json`
- Modify: design spec status line
- Test: all tests

**Interfaces:**
- Produces: reproducible developer and IDE-agent setup.

- [ ] **Step 1: Document exact local commands, Vercel Git import, environment variables, Supabase migration application, RLS verification query, public-data behavior, snapshot fallback, and paper-only safety boundary.**

- [ ] **Step 2: Add `.env.example` containing only `SUPABASE_URL=`, `SUPABASE_SECRET_KEY=`, and `DASHBOARD_ACCESS_TOKEN=`.**

- [ ] **Step 3: Run `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`; expect all pass.**

- [ ] **Step 4: Run `git diff --check` and a secret scan for private keys, JWTs, Supabase secret values, wallet material, and live-order methods; expect no findings.**

- [ ] **Step 5: Push every intended project file to `main` and verify GitHub reports a non-empty deployable repository.**

- [ ] **Step 6: Verify the repository root contains `package.json`, `package-lock.json`, `app/`, `lib/`, `components/`, `supabase/`, `README.md`, and `AGENT_SETUP.md`.**

- [ ] **Step 7: Commit with `docs: complete Vercel and Supabase handoff`.**
