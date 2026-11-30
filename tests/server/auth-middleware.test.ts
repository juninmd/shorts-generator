import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createAdminAuthMiddleware, createApiTokenMiddleware, createLinkAuthMiddleware, extractBearerToken } from "../../src/server/auth-middleware.js";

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

  it("rejects a request with a wrong query-string token", async () => {
    const res = await createLinkApp().request("/dashboard/data?token=wrong");
    expect(res.status).toBe(401);
  });

  it("allows a request with a valid query-string token, ignoring origin", async () => {
    const res = await createLinkApp().request("/dashboard/data?token=secret-admin-token", {
      headers: { origin: "http://evil.example" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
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
