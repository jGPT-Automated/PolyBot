import { z } from "zod";

const bookSchema = z.object({
  bid: z.number().min(0).max(1).nullable(),
  ask: z.number().min(0).max(1).nullable(),
  midpoint: z.number().min(0).max(1).nullable(),
  spread: z.number().min(0).max(1).nullable(),
  bidDepth: z.number().nonnegative(),
  askDepth: z.number().nonnegative(),
});

export const curveQuoteSchema = z.object({
  id: z.string().min(1).max(300),
  eventSlug: z.string().min(1).max(200),
  marketId: z.string().min(1).max(200),
  asset: z.enum(["BTC", "ETH"]),
  strike: z.number().positive(),
  expiry: z.iso.datetime(),
  yesTokenId: z.string().regex(/^\d+$/),
  noTokenId: z.string().regex(/^\d+$/),
  yes: bookSchema,
  no: bookSchema,
  fetchedAt: z.iso.datetime(),
});

export const marketRequestSchema = z.object({
  events: z.array(z.string().trim().min(3).max(300)).min(1).max(8),
  volatility: z.object({
    BTC: z.number().min(0.05).max(3).default(0.55),
    ETH: z.number().min(0.05).max(3).default(0.7),
  }).default({ BTC: 0.55, ETH: 0.7 }),
});

export const snapshotRequestSchema = z.object({
  id: z.string().min(1).max(200),
  capturedAt: z.iso.datetime(),
  spot: z.object({ BTC: z.number().positive(), ETH: z.number().positive() }),
  quotes: z.array(curveQuoteSchema).min(1).max(500),
});
