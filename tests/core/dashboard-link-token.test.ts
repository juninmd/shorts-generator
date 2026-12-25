import { createHmac, hkdfSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DASHBOARD_LINK_SCOPE,
  dashboardLinkTtlMs,
  signDashboardLinkToken,
  verifyDashboardLinkToken,
} from "../../src/core/dashboard-link-token.js";

const KEY = Buffer.alloc(32, 5);
const NOW = Date.UTC(2026, 11, 23, 12);
const HOUR = 3_600_000;

/** Signs an arbitrary payload exactly as the spec says (v1, HKDF "dashboard-link"). */
function forge(claims: unknown, key = KEY): string {
  const payload = Buffer.from(typeof claims === "string" ? claims : JSON.stringify(claims)).toString("base64url");
  const derived = Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), "dashboard-link", 32));
  return `v1.${payload}.${createHmac("sha256", derived).update(`v1.${payload}`).digest("base64url")}`;
}

describe("dashboard link token", () => {
  it("is v1.<payload>.<mac> and verifies until it expires", () => {
    const token = signDashboardLinkToken(KEY, NOW, 24 * HOUR);
    expect(token).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(token).toBe(forge({ scope: DASHBOARD_LINK_SCOPE, exp: NOW + 24 * HOUR }));
    expect(verifyDashboardLinkToken(token, KEY, NOW + 23 * HOUR)).toBe(true);
    expect(verifyDashboardLinkToken(token, KEY, NOW + 24 * HOUR)).toBe(false);
  });

  it("rejects another key, a tampered payload or mac, and malformed shapes", () => {
    const token = signDashboardLinkToken(KEY, NOW);
    const [, payload, mac] = token.split(".");
    expect(verifyDashboardLinkToken(token, Buffer.alloc(32, 6), NOW)).toBe(false);
    expect(verifyDashboardLinkToken(`v1.${payload}x.${mac}`, KEY, NOW)).toBe(false);
    expect(verifyDashboardLinkToken(`v1.${payload}.${mac!.slice(0, -1)}${mac!.endsWith("A") ? "B" : "A"}`, KEY, NOW)).toBe(false);
    for (const bad of ["", "v1", "v1..", `v2.${payload}.${mac}`, `${token}.extra`, "secret-admin-token"]) {
      expect(verifyDashboardLinkToken(bad, KEY, NOW)).toBe(false);
    }
  });

  it("rejects a correctly signed token with another scope, no expiry or a non-JSON payload", () => {
    expect(verifyDashboardLinkToken(forge({ scope: "admin", exp: NOW + HOUR }), KEY, NOW)).toBe(false);
    expect(verifyDashboardLinkToken(forge({ scope: DASHBOARD_LINK_SCOPE }), KEY, NOW)).toBe(false);
    expect(verifyDashboardLinkToken(forge("not json"), KEY, NOW)).toBe(false);
  });

  it("reads DASHBOARD_LINK_TTL_HOURS and falls back to 24 h", () => {
    expect(dashboardLinkTtlMs({ DASHBOARD_LINK_TTL_HOURS: "2" })).toBe(2 * HOUR);
    expect(dashboardLinkTtlMs({})).toBe(24 * HOUR);
    expect(dashboardLinkTtlMs({ DASHBOARD_LINK_TTL_HOURS: "-1" })).toBe(24 * HOUR);
    expect(dashboardLinkTtlMs({ DASHBOARD_LINK_TTL_HOURS: "abc" })).toBe(24 * HOUR);
    const prev = process.env.DASHBOARD_LINK_TTL_HOURS;
    delete process.env.DASHBOARD_LINK_TTL_HOURS;
    expect(verifyDashboardLinkToken(signDashboardLinkToken(KEY, NOW), KEY, NOW + 23 * HOUR)).toBe(true);
    if (prev !== undefined) process.env.DASHBOARD_LINK_TTL_HOURS = prev;
  });
});
