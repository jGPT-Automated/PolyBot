import { createHash, createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function verifyAccessToken(candidate: string, configuredToken: string): boolean {
  if (!candidate || !configuredToken) return false;
  return safeEqual(candidate, configuredToken);
}

function sign(expiry: string, secret: string): string {
  return createHmac("sha256", secret).update(expiry).digest("base64url");
}

export function createSessionValue(secret: string, expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1_000): string {
  const expiry = String(expiresAt);
  return `${expiry}.${sign(expiry, secret)}`;
}

export function verifySessionValue(value: string | undefined, secret: string, now = Date.now()): boolean {
  if (!value || !secret) return false;
  const [expiry, signature, ...rest] = value.split(".");
  if (!expiry || !signature || rest.length > 0 || Number(expiry) < now) return false;
  return safeEqual(signature, sign(expiry, secret));
}
