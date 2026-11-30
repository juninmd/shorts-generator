import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * OAuth `state` is sent through the browser and comes back on a public
 * callback, so it must be authenticated: an unsigned state lets anyone swap
 * another channel's token by guessing its id. The state is a signed, expiring
 * payload; no server-side session is needed.
 */
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

const encode = (value: string | Buffer): string => Buffer.from(value).toString("base64url");

const signature = (payload: string, secret: string | Buffer): string =>
  createHmac("sha256", secret).update(payload).digest("base64url");

export function signState(
  data: Record<string, unknown>,
  secret: string | Buffer,
  now = Date.now(),
): string {
  const payload = encode(JSON.stringify({ ...data, exp: now + TTL_MS }));
  return `${payload}.${signature(payload, secret)}`;
}

export function verifyState<T extends Record<string, unknown>>(
  state: string,
  secret: string | Buffer,
  now = Date.now(),
): T | null {
  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [payload, provided] = parts as [string, string];
  if (!payload || !provided) return null;

  const expected = signature(payload, secret);
  const givenBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(expected);
  if (givenBuf.length !== expectedBuf.length || !timingSafeEqual(givenBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
    const exp = (parsed as { exp?: unknown }).exp;
    if (typeof exp !== "number" || exp <= now) return null;
    return parsed;
  } catch {
    return null;
  }
}
