import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createAdminAuthMiddleware, createApiTokenMiddleware, createLinkAuthMiddleware, extractBearerToken } from "../../src/server/auth-middleware.js";
import { signDashboardLinkToken } from "../../src/core/dashboard-link-token.js";

const config = {
  adminToken: "secret-admin-token",
  allowedOrigins: ["http://localhost:5173"],
  databaseUrl: "postgres://example",
  encryptionKey: Buffer.alloc(32, 7),
  encryptionKeyVersion: "v1",
} as const;

function createApp() {
  const app = new Hono();
  app.use("/admin/*", createAdminAuthMiddleware(config));
  app.get("/admin/channels", (c) => c.json({ ok: true }));
  return app;
}

describe("createAdminAuthMiddleware", () => {
  it("rejects requests without a bearer token", async () => {
    const res = await createApp().request("/admin/channels", {
      headers: { origin: "http://localhost:5173" },
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("rejects requests from an unknown origin", async () => {
    const res = await createApp().request("/admin/channels", {
      headers: {
        origin: "http://evil.example",
        authorization: "Bearer secret-admin-token",
      },
    });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Origin not allowed" });
  });

  it("rejects requests with an incorrect bearer token", async () => {
    const res = await createApp().request("/admin/channels", {
      headers: {
        origin: "http://localhost:5173",
        authorization: "Bearer wrong-token",
      },
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("allows requests with a valid bearer token and allowed origin", async () => {
    const res = await createApp().request("/admin/channels", {
      headers: {
        origin: "http://localhost:5173",
        authorization: "Bearer secret-admin-token",
      },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  describe("createAdminAuthMiddleware with empty allowedOrigins", () => {
    it("rejects all origins when allowedOrigins is empty", async () => {
      const emptyConfig = {
        adminToken: "token",
        allowedOrigins: [],
        databaseUrl: "postgres://x",
        encryptionKey: Buffer.alloc(32),
        encryptionKeyVersion: "v1",
      } as const;
      const app = new Hono();
      app.use("/admin/*", createAdminAuthMiddleware(emptyConfig));
      app.get("/admin/test", (c) => c.json({ ok: true }));

      const res = await app.request("/admin/test", {
        headers: { origin: "http://localhost:5173", authorization: "Bearer token" },
      });
      expect(res.status).toBe(403);
    });
  });

  describe("isOriginAllowed", () => {
    it("rejects when no origin header is provided", async () => {
      const res = await createApp().request("/admin/channels", {
        headers: {
          authorization: "Bearer secret-admin-token",
        },
      });

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Origin not allowed" });
    });
  });

  describe("tokensMatch length mismatch", () => {
    it("rejects token with different length but matching prefix", async () => {
      const res = await createApp().request("/admin/channels", {
        headers: {
          origin: "http://localhost:5173",
          authorization: "Bearer secret-admin-token-extra",
        },
      });

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    });
  });

  describe("isOriginAllowed empty origin coverage", () => {
    it("rejects when origin is empty string", async () => {
      const res = await createApp().request("/admin/channels", {
        headers: {
          origin: "",
          authorization: "Bearer secret-admin-token",
        },
      });

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Origin not allowed" });
    });
  });
});

describe("createLinkAuthMiddleware", () => {
  function createLinkApp() {
    const app = new Hono();
    app.use("/dashboard/*", createLinkAuthMiddleware(config));
    app.get("/dashboard/data", (c) => c.json({ ok: true }));
    return app;
  }

  it("rejects a request with no token at all", async () => {
    const res = await createLinkApp().request("/dashboard/data");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("refuses the admin token in the query string (it must never travel in a URL)", async () => {
    const res = await createLinkApp().request("/dashboard/data?token=secret-admin-token");
    expect(res.status).toBe(401);
  });

  it("allows a valid read-only link token in ?t=, ignoring origin", async () => {
    const res = await createLinkApp().request(`/dashboard/data?t=${signDashboardLinkToken(config.encryptionKey)}`, {
      headers: { origin: "http://evil.example" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("rejects an expired or tampered link token", async () => {
    const expired = signDashboardLinkToken(config.encryptionKey, Date.now() - 2 * 86_400_000);
    expect((await createLinkApp().request(`/dashboard/data?t=${expired}`)).status).toBe(401);
    const tampered = `${signDashboardLinkToken(config.encryptionKey)}x`;
    expect((await createLinkApp().request(`/dashboard/data?t=${tampered}`)).status).toBe(401);
  });

  it("does not let a valid link token rescue a wrong bearer header", async () => {
    const res = await createLinkApp().request(`/dashboard/data?t=${signDashboardLinkToken(config.encryptionKey)}`, {
      headers: { authorization: "Bearer wrong" },
    });
    expect(res.status).toBe(401);
  });

  it("does not accept a link token as the admin bearer token", async () => {
    const app = new Hono();
    app.use("/admin/*", createAdminAuthMiddleware(config));
    app.get("/admin/channels", (c) => c.json([]));
    const res = await app.request("/admin/channels", {
      headers: { authorization: `Bearer ${signDashboardLinkToken(config.encryptionKey)}`, origin: "http://localhost:5173" },
    });
    expect(res.status).toBe(401);
  });

  it("allows a request authenticated via a bearer header instead of the query token", async () => {
    const res = await createLinkApp().request("/dashboard/data", {
      headers: { authorization: "Bearer secret-admin-token" },
    });
    expect(res.status).toBe(200);
  });
});

describe("createApiTokenMiddleware", () => {
  function apiApp() {
    const app = new Hono();
    app.use("/api/jobs", createApiTokenMiddleware());
    app.get("/api/jobs", (c) => c.json({ ok: true }));
    return app;
  }

  it("fails closed when ADMIN_API_TOKEN is not configured", async () => {
    const previous = process.env.ADMIN_API_TOKEN;
    delete process.env.ADMIN_API_TOKEN;
    try {
      const res = await apiApp().request("/api/jobs");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "Admin API disabled" });
    } finally {
      if (previous !== undefined) process.env.ADMIN_API_TOKEN = previous;
    }
  });

  it("accepts the configured token and rejects a wrong one", async () => {
    const previous = process.env.ADMIN_API_TOKEN;
    process.env.ADMIN_API_TOKEN = "api-secret";
    try {
      const ok = await apiApp().request("/api/jobs", {
        headers: { authorization: "Bearer api-secret" },
      });
      expect(ok.status).toBe(200);
      const denied = await apiApp().request("/api/jobs", {
        headers: { authorization: "Bearer wrong" },
      });
      expect(denied.status).toBe(401);
    } finally {
      if (previous === undefined) delete process.env.ADMIN_API_TOKEN;
      else process.env.ADMIN_API_TOKEN = previous;
    }
  });
});

describe("extractBearerToken", () => {
  it("returns null for undefined header", () => {
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it("returns null for non-Bearer scheme", () => {
    expect(extractBearerToken("Basic dXNlcjpwYXNz")).toBeNull();
  });

  it("returns null for Bearer with no token", () => {
    expect(extractBearerToken("Bearer")).toBeNull();
  });

  it("returns the token for valid Bearer header", () => {
    expect(extractBearerToken("Bearer my-token")).toBe("my-token");
  });
});
