import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/**
 * Short-lived, read-only credential for the dashboard link sent to Telegram.
 * The link used to carry ADMIN_API_TOKEN itself, so anyone who saw the message
 * (or a proxy log, browser history, Referer) got full admin access. This token
 * only opens the dashboard routes and expires.
 *
 * Format: `v1.<base64url(payload)>.<base64url(hmac)>`, HMAC-SHA256 with a key
 * derived (HKDF, info "dashboard-link") from CONTROL_PLANE_ENCRYPTION_KEY.
 */
export const DASHBOARD_LINK_SCOPE = "dashboard:read";
const VERSION = "v1";
const DEFAULT_TTL_HOURS = 24;

const deriveKey = (masterKey: Buffer): Buffer =>
  Buffer.from(hkdfSync("sha256", masterKey, Buffer.alloc(0), "dashboard-link", 32));

const mac = (payload: string, masterKey: Buffer): string =>
  createHmac("sha256", deriveKey(masterKey)).update(`${VERSION}.${payload}`).digest("base64url");

/** DASHBOARD_LINK_TTL_HOURS, or 24 h when unset or not a positive number. */
export function dashboardLinkTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  const hours = Number(env.DASHBOARD_LINK_TTL_HOURS);
  return (Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_TTL_HOURS) * 60 * 60 * 1000;
}

export function signDashboardLinkToken(masterKey: Buffer, now = Date.now(), ttlMs = dashboardLinkTtlMs()): string {
  const payload = Buffer.from(JSON.stringify({ scope: DASHBOARD_LINK_SCOPE, exp: now + ttlMs })).toString("base64url");
  return `${VERSION}.${payload}.${mac(payload, masterKey)}`;
}

/** True only for an untampered, unexpired token with the dashboard scope. */
export function verifyDashboardLinkToken(token: string, masterKey: Buffer, now = Date.now()): boolean {
  const [version, payload, given, ...rest] = token.split(".");
  if (version !== VERSION || !payload || !given || rest.length > 0) return false;
  const expected = Buffer.from(mac(payload, masterKey));
  const provided = Buffer.from(given);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return false;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { scope?: unknown; exp?: unknown };
    return claims.scope === DASHBOARD_LINK_SCOPE && typeof claims.exp === "number" && claims.exp > now;
  } catch {
    return false;
  }
}
