import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { ZodError, type z } from "zod";
import { logger } from "../core/logger.js";

/**
 * Input checks for routes. A failed check throws a ZodError, which
 * routeErrorResponse turns into the same 400 body every route returns.
 */
export function parseParam<S extends z.ZodType>(c: Context, name: string, schema: S): z.output<S> {
  return schema.parse(c.req.param(name));
}

/** Malformed JSON is treated as a failed check (undefined does not match an object schema). */
export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const raw: unknown = await c.req.json().catch(() => undefined);
  return schema.parse(raw);
}

export function invalidRequestResponse(c: Context, error: ZodError) {
  return c.json({ error: "Invalid request", details: error.flatten() }, 400);
}

/** App onError: validation failures become 400; anything else stays a logged 500. */
export function routeErrorResponse(err: Error, c: Context): Response {
  if (err instanceof ZodError) return invalidRequestResponse(c, err);
  if (err instanceof HTTPException) return err.getResponse();
  logger.error({ err, path: c.req.path }, "Unhandled route error");
  return c.text("Internal Server Error", 500);
}
