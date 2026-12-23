import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import { registerYouTubeOAuthCallbackRoute } from "../../src/server/admin-oauth-callback-routes.js";
import { registerYoutubeOAuthRoutes } from "../../src/server/youtube-oauth-routes.js";
import { OAUTH_PAGE_HEADERS } from "../../src/server/oauth-page-headers.js";
import { signState } from "../../src/core/oauth-state.js";

const sendTelegramText = vi.fn();
vi.mock("../../src/core/telegram-client.js", () => ({
  sendTelegramText: (...args: unknown[]) => sendTelegramText(...args),
}));
vi.mock("googleapis", () => ({
  google: {
    auth: {
      OAuth2: vi.fn().mockImplementation(function () {
        return { getToken: vi.fn().mockResolvedValue({ tokens: { refresh_token: "rt" } }) };
      }),
    },
  },
}));
vi.mock("../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const EVIL = '<img src=x onerror=alert(1)>';
const state = () => encodeURIComponent(signState({ channelId: "c1", accountId: "a1", redirectUri: "https://example.test/cb" }, "s"));

describe("public OAuth callbacks: hostile names, headers and error bodies", () => {
  let app: Hono;
  let getBundle: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sendTelegramText.mockReset();
    getBundle = vi.fn().mockResolvedValue({
      channel: { name: EVIL },
      publishingAccounts: [{ id: "a1", provider: "youtube", clientId: "c", clientSecret: "s", label: EVIL }],
    });
    app = new Hono();
    registerYoutubeOAuthRoutes(app);
    registerYouTubeOAuthCallbackRoute(app, {
      repository: { getBundle, updatePublishingAccount: vi.fn() },
      secretStore: { encryptToken: vi.fn().mockReturnValue("enc") },
      resolver: {
        resolveRunConfig: vi.fn().mockResolvedValue({
          telegramAccount: { token: "tok", accountIdentifier: "chat" },
          channel: { name: EVIL },
        }),
      },
    } as never);
  });

  it("escapes the channel and account names in the page and in the Telegram HTML message", async () => {
    const res = await app.request(`/oauth/callback?code=abc&state=${state()}`);
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(page).not.toContain("<img");
    const message = String(sendTelegramText.mock.calls[0]?.[2]);
    expect(message).toContain("Canal: &lt;img src=x onerror=alert(1)&gt;");
    expect(message).toContain("Conta: &lt;img src=x onerror=alert(1)&gt;");
    expect(message).not.toContain("<img");
  });

  it("ships the success page without inline script, with CSP and nosniff", async () => {
    const res = await app.request(`/oauth/callback?code=abc&state=${state()}`);
    const page = await res.text();
    expect(page).not.toMatch(/<script/i);
    expect(page).toContain("Você pode fechar esta aba.");
    for (const [name, value] of Object.entries(OAUTH_PAGE_HEADERS)) {
      expect(res.headers.get(name)).toBe(value);
    }
  });

  it("keeps internal error details out of the public response", async () => {
    getBundle.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:5432"));
    const res = await app.request(`/oauth/callback?code=abc&state=${state()}`);
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).toBe("Authentication failed");
    expect(body).not.toContain("ECONNREFUSED");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("sends the same headers on the Telegram reauth callback, error responses included", async () => {
    const res = await app.request("/api/youtube/callback");
    expect(res.status).toBe(400);
    for (const [name, value] of Object.entries(OAUTH_PAGE_HEADERS)) {
      expect(res.headers.get(name)).toBe(value);
    }
  });
});
