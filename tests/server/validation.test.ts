import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { parseBody, parseParam, routeErrorResponse } from "../../src/server/validation.js";

const idSchema = z.string().min(3);
const bodySchema = z.object({ name: z.string().min(1) });

function appWith(handler: (c: Parameters<Parameters<Hono["get"]>[1]>[0]) => unknown): Hono {
  const app = new Hono().onError(routeErrorResponse);
  app.get("/item/:id", async (c) => c.json({ ok: await handler(c) }));
  app.post("/item", async (c) => c.json({ ok: await parseBody(c, bodySchema) }));
  return app;
}

describe("route validation", () => {
  it("answers 400 with the shared body when a path param is too short", async () => {
    const app = appWith((c) => parseParam(c, "id", idSchema));
    const res = await app.request("/item/ab");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Invalid request", details: expect.any(Object) });
  });

  it("returns the parsed param when it is valid", async () => {
    const app = appWith((c) => parseParam(c, "id", idSchema));
    expect(await (await app.request("/item/abc")).json()).toEqual({ ok: "abc" });
  });

  it("treats a body that is not JSON as a failed check, not a crash", async () => {
    const app = appWith(() => null);
    const res = await app.request("/item", { method: "POST", body: "{not json" });
    expect(res.status).toBe(400);
  });

  it("passes Hono HTTP exceptions through with their own status", async () => {
    const app = new Hono().onError(routeErrorResponse);
    app.get("/forbidden", () => {
      throw new HTTPException(403, { message: "nope" });
    });
    expect((await app.request("/forbidden")).status).toBe(403);
  });

  it("keeps non-validation failures as a plain 500", async () => {
    const app = new Hono().onError(routeErrorResponse);
    app.get("/boom", () => {
      throw new Error("db down");
    });
    const res = await app.request("/boom");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Internal Server Error");
  });
});
