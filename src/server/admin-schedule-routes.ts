import type { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { logger } from "../core/logger.js";
import { channelIdSchema } from "./admin-schemas.js";
import { scheduleEntrySchema } from "./admin-cut-schemas.js";
import type { AdminDeps } from "./admin-helpers.js";
import { parseParam, parseBody } from "./validation.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const scheduleRangeSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export function registerScheduleRoutes(admin: Hono, deps: AdminDeps): void {
  const { scheduleRepository, cutsRepository } = deps;

  admin.get("/channels/:channelId/schedule", async (c) => {
    const channelId = parseParam(c, "channelId", channelIdSchema);
    const range = scheduleRangeSchema.parse({ from: c.req.query("from"), to: c.req.query("to") });
    const from = range.from ?? new Date().toISOString();
    const to = range.to ?? new Date(Date.parse(from) + 7 * DAY_MS).toISOString();
    return c.json(await scheduleRepository.listEntries(channelId, from, to));
  });

  admin.post("/channels/:channelId/schedule", async (c) => {
    const channelId = parseParam(c, "channelId", channelIdSchema);
    const parsed = await parseBody(c, scheduleEntrySchema);
    const cutId = parsed.cutId ?? null;
    if (cutId) {
      const cuts = await cutsRepository.listCuts(channelId);
      if (!cuts.some((cut) => cut.id === cutId)) {
        return c.json({ error: "Cut not found for this channel" }, 404);
      }
    }
    const id = randomUUID();
    await scheduleRepository.addEntry({
      id,
      channelId,
      cutId,
      kind: parsed.kind,
      runAt: parsed.runAt,
      createdAt: new Date().toISOString(),
    });
    logger.info({ channelId, action: "schedule-create" }, "Schedule entry saved");
    return c.json({ id }, 201);
  });

  admin.delete("/channels/:channelId/schedule/:entryId", async (c) => {
    const channelId = parseParam(c, "channelId", channelIdSchema);
    const removed = await scheduleRepository.deleteEntry(channelId, c.req.param("entryId"));
    if (!removed) {
      return c.json({ error: "Schedule entry not found" }, 404);
    }
    logger.info({ channelId, action: "schedule-delete" }, "Schedule entry removed");
    return c.json({ status: "deleted" });
  });
}
