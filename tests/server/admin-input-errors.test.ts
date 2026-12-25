import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import { registerChannelRoutes } from "../../src/server/admin-channel-routes.js";
import { registerRunRoutes } from "../../src/server/admin-run-routes.js";
import { routeErrorResponse } from "../../src/server/validation.js";

// Mounted like production: admin sub-app under the app whose onError maps ZodError to 400.
describe("admin routes: client input errors are 4xx, not 500", () => {
  let app: Hono;
  let deps: any;

  beforeEach(() => {
    deps = {
      repository: { getBundle: vi.fn(), saveBundle: vi.fn() },
      runRepository: {
        listRuns: vi.fn().mockResolvedValue([{ id: "r1" }, { id: "r2" }]),
        countRuns: vi.fn().mockResolvedValue(45),
      },
      secretStore: {},
      resolver: {},
    };
    const admin = new Hono();
    registerChannelRoutes(admin, deps);
    registerRunRoutes(admin, deps);
    app = new Hono();
    app.onError(routeErrorResponse);
    app.route("/api/admin", admin);
  });

  const put = (body: string) =>
    app.request("/api/admin/channels/canal-a", { method: "PUT", body, headers: { "Content-Type": "application/json" } });

  it("PUT /channels/:id with malformed JSON returns 400 Invalid request", async () => {
    const res = await put("{");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Invalid request" });
    expect(deps.repository.saveBundle).not.toHaveBeenCalled();
  });

  it("PUT /channels/:id with an empty body returns 400", async () => {
    expect((await put("")).status).toBe(400);
  });

  it("GET /runs rejects an invalid channelId with 400 and never queries", async () => {
    const res = await app.request("/api/admin/runs?channelId=x");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Invalid request" });
    expect(deps.runRepository.listRuns).not.toHaveBeenCalled();
    expect(deps.runRepository.countRuns).not.toHaveBeenCalled();
  });

  it("GET /runs treats an empty channelId as no filter", async () => {
    const res = await app.request("/api/admin/runs?channelId=");
    expect(res.status).toBe(200);
    expect(deps.runRepository.countRuns).toHaveBeenCalledWith(undefined);
  });

  it("GET /runs keeps the array body and adds X-Total-Count for the same filter", async () => {
    const res = await app.request("/api/admin/runs?channelId=canal-a&limit=2");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: "r1" }, { id: "r2" }]);
    expect(res.headers.get("X-Total-Count")).toBe("45");
    expect(deps.runRepository.listRuns).toHaveBeenCalledWith("canal-a", 2, 0);
    expect(deps.runRepository.countRuns).toHaveBeenCalledWith("canal-a");
  });
});
