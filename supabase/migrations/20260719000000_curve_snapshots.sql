create extension if not exists pgcrypto;

create table if not exists public.snapshot_sets (
  id uuid primary key default gen_random_uuid(),
  captured_at timestamptz not null default now(),
  btc_spot numeric(20, 8) not null check (btc_spot > 0),
  eth_spot numeric(20, 8) not null check (eth_spot > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.snapshot_quotes (
  snapshot_id uuid not null references public.snapshot_sets(id) on delete cascade,
  quote_id text not null,
  event_slug text not null,
  market_id text not null,
  asset text not null check (asset in ('BTC', 'ETH')),
  strike numeric(20, 8) not null check (strike > 0),
  expiry timestamptz not null,
  yes_token_id text not null,
  no_token_id text not null,
  yes_bid numeric(10, 8) check (yes_bid between 0 and 1),
  yes_ask numeric(10, 8) check (yes_ask between 0 and 1),
  no_bid numeric(10, 8) check (no_bid between 0 and 1),
  no_ask numeric(10, 8) check (no_ask between 0 and 1),
  fetched_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (snapshot_id, quote_id)
);

create index if not exists snapshot_sets_captured_at_idx on public.snapshot_sets (captured_at desc);
create index if not exists snapshot_quotes_curve_idx on public.snapshot_quotes (asset, strike, expiry);
create index if not exists snapshot_quotes_event_idx on public.snapshot_quotes (event_slug);

alter table public.snapshot_sets enable row level security;
alter table public.snapshot_quotes enable row level security;

-- Intentionally no anon/authenticated policies in v1. The dashboard writes through
-- its server-only SUPABASE_SECRET_KEY; browser clients cannot access these tables.
