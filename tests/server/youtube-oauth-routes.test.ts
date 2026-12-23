import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Hono } from "hono";
import { registerYoutubeOAuthRoutes } from "../../src/server/youtube-oauth-routes.js";
import * as controlPlaneConfig from "../../src/core/control-plane-config.js";
import * as controlPlaneDb from "../../src/core/control-plane-db.js";
import * as secretStore from "../../src/core/secret-store.js";
import { signState } from "../../src/core/oauth-state.js";

const mockGetToken = vi.fn().mockResolvedValue({ tokens: {} });
const mockSetCredentials = vi.fn();
const mockList = vi.fn().mockResolvedValue({ data: { items: [] } });
const mockSendMessage = vi.fn().mockResolvedValue({});

/** The callback only accepts a state signed with the client secret. */
const signedState = () =>
  encodeURIComponent(signState({ channelId: "channel1" }, "clientSecret"));

vi.mock("googleapis", () => {
  return {
    google: {
      auth: {
        OAuth2: class {
          getToken = vi.fn().mockImplementation((...args) => mockGetToken(...args));
          setCredentials = vi.fn().mockImplementation((...args) => mockSetCredentials(...args));
        },
      },
      youtube: vi.fn().mockReturnValue({
        channels: {
          list: vi.fn().mockImplementation((...args) => mockList(...args)),
        },
      }),
    },
  };
});

vi.mock("grammy", () => {
    return {
        Bot: class {
            api = {
                sendMessage: vi.fn().mockImplementation((...args) => mockSendMessage(...args)),
            };
        }
    }
});

vi.mock("../../src/core/logger.js", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("../../src/core/control-plane-config.js", () => ({
  tryLoadControlPlaneConfig: vi.fn(),
}));

vi.mock("../../src/core/control-plane-db.js", () => ({
  getControlPlanePool: vi.fn(),
}));

const mockGetBundle = vi.fn();
const mockSaveBundle = vi.fn();

vi.mock("../../src/core/channel-bundle-repository.js", () => {
    return { ChannelBundleRepository: class {
        getBundle = vi.fn().mockImplementation((...args) => mockGetBundle(...args));
        saveBundle = vi.fn().mockImplementation((...args) => mockSaveBundle(...args));
    }};
});

vi.mock("../../src/core/secret-store.js", () => {
    const mockStore = {
        encryptToken: vi.fn().mockReturnValue("encrypted"),
        decryptToken: vi.fn().mockReturnValue("decrypted")
    };
    return {
        createSecretStore: vi.fn().mockReturnValue(mockStore),
        __mockStore: mockStore
    };
});

describe("youtube-oauth-routes", () => {
  let app: Hono;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    app = new Hono();
    registerYoutubeOAuthRoutes(app);
    originalEnv = { ...process.env };
    vi.clearAllMocks();
    mockGetToken.mockReset();
    mockGetToken.mockResolvedValue({ tokens: {} });
    mockSetCredentials.mockReset();
    mockList.mockReset();
    mockList.mockResolvedValue({ data: { items: [] } });
    mockGetBundle.mockReset();
    mockSaveBundle.mockReset();
    mockSendMessage.mockReset();
    mockSendMessage.mockResolvedValue({});
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns 400 if code or state are missing", async () => {
    const res = await app.request("/api/youtube/callback");
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("Missing code or state");
  });

  it("returns 500 if control plane is not configured", async () => {
    vi.mocked(controlPlaneConfig.tryLoadControlPlaneConfig).mockReturnValueOnce(null);
    const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Control plane not configured");
  });

  it("returns 500 if youtube env vars are missing", async () => {
    vi.mocked(controlPlaneConfig.tryLoadControlPlaneConfig).mockReturnValueOnce({} as any);
    delete process.env.YOUTUBE_CLIENT_ID;
    const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Missing YouTube credentials or SERVER_PUBLIC_URL");
  });

  it("returns 400 for an unsigned state (guessed channel id)", async () => {
    process.env.YOUTUBE_CLIENT_ID = "clientId";
    process.env.YOUTUBE_CLIENT_SECRET = "clientSecret";
    process.env.SERVER_PUBLIC_URL = "http://localhost:3000";
    vi.mocked(controlPlaneConfig.tryLoadControlPlaneConfig).mockReturnValue({} as any);
    const res = await app.request("/api/youtube/callback?code=123&state=channel1");
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("Invalid state");
  });

  describe("with env vars", () => {
    beforeEach(() => {
      process.env.YOUTUBE_CLIENT_ID = "clientId";
      process.env.YOUTUBE_CLIENT_SECRET = "clientSecret";
      process.env.SERVER_PUBLIC_URL = "http://localhost:3000";
      vi.mocked(controlPlaneConfig.tryLoadControlPlaneConfig).mockReturnValue({} as any);
      mockGetToken.mockResolvedValue({ tokens: { refresh_token: "refresh" } });
    });

    it("returns error HTML if token has no refresh_token", async () => {
      mockGetToken.mockResolvedValueOnce({ tokens: { access_token: "123" } });

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("Token não gerado");
    });

    it("handles 500 on exchange error", async () => {
      mockGetToken.mockRejectedValueOnce(new Error("exchange failed"));

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(500);
      expect(await res.text()).toBe("Failed to exchange OAuth code");
    });

    it("returns 400 with retry guidance when the code was already used or expired", async () => {
      mockGetToken.mockRejectedValueOnce(new Error("invalid_grant"));

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(400);
      expect(await res.text()).toContain("expirado ou já usado");
    });

    it("still returns success when the Telegram notification fails", async () => {
      mockGetToken.mockResolvedValueOnce({ tokens: { refresh_token: "refresh" } });
      mockSendMessage.mockRejectedValueOnce(new Error("Call to 'sendMessage' failed! (401: Unauthorized)"));
      mockGetBundle.mockResolvedValueOnce({
        channel: { name: "Bundle Channel" },
        publishingAccounts: [{ provider: "youtube", id: "existing1", encryptedToken: "old" }],
      });
      process.env.TELEGRAM_BOT_TOKEN = "global-token";
      process.env.TELEGRAM_CHAT_ID = "global-chat";

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("Token atualizado com sucesso!");
      expect(mockSaveBundle).toHaveBeenCalled();
    });

    it("still returns success when the Telegram notification throws a non-Error", async () => {
      mockGetToken.mockResolvedValueOnce({ tokens: { refresh_token: "refresh" } });
      mockSendMessage.mockRejectedValueOnce("network down");
      mockGetBundle.mockResolvedValueOnce({
        channel: { name: "Bundle Channel" },
        publishingAccounts: [{ provider: "youtube", id: "existing1", encryptedToken: "old" }],
      });
      process.env.TELEGRAM_BOT_TOKEN = "global-token";
      process.env.TELEGRAM_CHAT_ID = "global-chat";

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("Token atualizado com sucesso!");
    });

    it("returns 500 when the exchange fails with a non-Error", async () => {
      mockGetToken.mockRejectedValueOnce("boom");

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(500);
      expect(await res.text()).toBe("Failed to exchange OAuth code");
    });

    it("returns 404 if bundle is not found", async () => {
      mockGetBundle.mockResolvedValueOnce(null);

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("Channel channel1 not found");
    });

    it("updates existing account and notifies via global telegram", async () => {
      mockList.mockResolvedValueOnce({ data: { items: [{ snippet: { title: "Auth Channel" }, id: "auth1" }] } });

      const mockBundle = {
        channel: { name: "Bundle Channel" },
        publishingAccounts: [{ provider: "youtube", id: "existing1", encryptedToken: "old" }],
      };

      mockGetBundle.mockResolvedValueOnce(mockBundle);

      process.env.TELEGRAM_BOT_TOKEN = "global-token";
      process.env.TELEGRAM_CHAT_ID = "global-chat";

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain("Token atualizado com sucesso!");
      expect(text).toContain("Auth Channel");

      expect(mockSaveBundle).toHaveBeenCalledWith(expect.objectContaining({
          publishingAccounts: [expect.objectContaining({ provider: "youtube", encryptedToken: "encrypted", accountIdentifier: "Auth Channel" })]
      }));
    });

    it("escapes a hostile channel title in the page and the Telegram message, and sends no-script headers", async () => {
      const evil = '<img src=x onerror=alert(1)>';
      mockList.mockResolvedValueOnce({ data: { items: [{ snippet: { title: evil }, id: "auth1" }] } });
      mockGetBundle.mockResolvedValueOnce({
        channel: { name: evil },
        publishingAccounts: [{ provider: "youtube", id: "existing1", encryptedToken: "old" }],
      });
      process.env.TELEGRAM_BOT_TOKEN = "global-token";
      process.env.TELEGRAM_CHAT_ID = "global-chat";

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      const page = await res.text();
      expect(page).toContain("&lt;img src=x onerror=alert(1)&gt;");
      expect(page).not.toContain("<img");
      const telegramText = String(mockSendMessage.mock.calls[0]?.[1]);
      expect(telegramText).toContain("&lt;img src=x onerror=alert(1)&gt;");
      expect(telegramText).not.toContain("<img");
      expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    });

    it("creates new account and notifies via channel specific telegram, handles missing channel info", async () => {
      mockList.mockRejectedValueOnce(new Error("fetch error"));

      const mockBundle = {
        channel: { name: "Bundle Channel" },
        publishingAccounts: [{ provider: "telegram", id: "tg1", encryptedToken: "encTg", accountIdentifier: "channel-chat" }],
      };
      mockGetBundle.mockResolvedValueOnce(mockBundle);

      const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain("Token atualizado com sucesso!");

      expect(mockSaveBundle).toHaveBeenCalledWith(expect.objectContaining({
          publishingAccounts: expect.arrayContaining([expect.objectContaining({ provider: "youtube", accountIdentifier: "Bundle Channel" })])
      }));
    });

    it("handles decrypt token failure and falls back to global env vars", async () => {
        const mockBundle = {
          channel: { name: "Bundle Channel" },
          publishingAccounts: [{ provider: "telegram", id: "tg1", encryptedToken: "encTg", accountIdentifier: "channel-chat" }],
        };
        mockGetBundle.mockResolvedValueOnce(mockBundle);

        process.env.TELEGRAM_BOT_TOKEN = "global-token";
        process.env.TELEGRAM_CHAT_ID = "global-chat";

        (secretStore as any).__mockStore.decryptToken.mockImplementationOnce(() => { throw new Error("decrypt failed"); });

        const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
        expect(res.status).toBe(200);
        // telegram will use fallback vars and sendMessage will still be called via Bot mock
    });
  });
});

describe("additional branches 2", () => {
    let app: any;
    beforeEach(() => {
        app = new Hono();
        registerYoutubeOAuthRoutes(app);
        process.env.YOUTUBE_CLIENT_ID = "clientId";
        process.env.YOUTUBE_CLIENT_SECRET = "clientSecret";
        process.env.SERVER_PUBLIC_URL = "http://localhost:3000";
        vi.mocked(controlPlaneConfig.tryLoadControlPlaneConfig).mockReturnValue({} as any);
        mockGetToken.mockResolvedValue({ tokens: { refresh_token: "refresh" } });
    });
    it("handles bot token and chat id from env safely when telegram account lacks it", async () => {
        mockList.mockResolvedValueOnce({ data: { items: [{ snippet: { title: "Auth Channel" }, id: "auth1" }] } });

        const mockBundle = {
          channel: { name: "Bundle Channel" },
          publishingAccounts: [{ provider: "telegram", id: "tg1", encryptedToken: "encTg", accountIdentifier: "channel-chat" }],
        };
        mockGetBundle.mockResolvedValueOnce(mockBundle);

        process.env.TELEGRAM_BOT_TOKEN = "global-token";
        process.env.TELEGRAM_CHAT_ID = "global-chat";
        (secretStore as any).__mockStore.decryptToken.mockReturnValueOnce(undefined);

        const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
        expect(res.status).toBe(200);
    });

    it("covers the missing error branches", async () => {
        mockList.mockRejectedValueOnce(new Error("fetch error"));
        const mockBundle = {
          channel: { name: "Bundle Channel" },
          publishingAccounts: [
              { provider: "youtube", id: "existing1", encryptedToken: "old" },
              { provider: "telegram", id: "tg1", encryptedToken: "encTg", accountIdentifier: "channel-chat" }
          ],
        };
        mockGetBundle.mockResolvedValueOnce(mockBundle);

        (secretStore as any).__mockStore.decryptToken.mockImplementationOnce(() => { throw "string error"; });

        const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
        expect(res.status).toBe(200);
    });
});

describe("additional branches 4", () => {
    let app: any;
    beforeEach(() => {
        app = new Hono();
        registerYoutubeOAuthRoutes(app);
        process.env.YOUTUBE_CLIENT_ID = "clientId";
        process.env.YOUTUBE_CLIENT_SECRET = "clientSecret";
        process.env.SERVER_PUBLIC_URL = "http://localhost:3000";
        vi.mocked(controlPlaneConfig.tryLoadControlPlaneConfig).mockReturnValue({} as any);
        mockGetToken.mockResolvedValue({ tokens: { refresh_token: "refresh" } });
    });

    it("covers the missing string error from youtube api", async () => {
        mockList.mockRejectedValueOnce("string error");
        const mockBundle = {
          channel: { name: "Bundle Channel" },
          publishingAccounts: [
              { provider: "youtube", id: "existing1", encryptedToken: "old" }
          ],
        };
        mockGetBundle.mockResolvedValueOnce(mockBundle);

        const res = await app.request(`/api/youtube/callback?code=123&state=${signedState()}`);
        expect(res.status).toBe(200);
    });
});
