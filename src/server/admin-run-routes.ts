

import type { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { buildManagedPipelineConfig } from "../core/channel-config-resolver.js";
import { loadConfig } from "../core/config.js";
import { logger } from "../core/logger.js";
import { runPipeline } from "../core/pipeline.js";
import { runQuizPipeline } from "../core/quiz/quiz-pipeline.js";
import { channelIdSchema } from "./admin-schemas.js";
import { type AdminDeps, isCutsOnlyMode, mapQuizResultToPipeline } from "./admin-helpers.js";
import { parseParam } from "./validation.js";

// Non-numeric input falls back to the default; numeric input is floored and clamped so SQL never sees NaN or a negative LIMIT/OFFSET.
function parsePagingParam(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = raw ? Math.floor(Number(raw)) : fallback;
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function registerRunRoutes(admin: Hono, deps: AdminDeps): void {
  const { runRepository, resolver } = deps;

  admin.post("/channels/:channelId/runs", async (c) => {
    const adminId = "system";
    const channelId = parseParam(c, "channelId", channelIdSchema);
    const runId = randomUUID();
    const resolved = await resolver.resolveRunConfig(runId, channelId);
    if (resolved.channel.channelType === "generated") {
      return c.json({ error: "Generated channels run through generate:channel, not through managed runs" }, 409);
    }
    if (isCutsOnlyMode() && resolved.channel.channelType !== "cuts") {
      return c.json({ error: "Quiz runs are disabled while CHANNEL_FLOW_MODE=cuts" }, 409);
    }
    await runRepository.createRun(runId, channelId, adminId, {
      channel: resolved.channel,
      profile: resolved.profile,
      focuses: resolved.focuses,
      sources: resolved.sources,
      youtubeAccount: {
        id: resolved.publishingAccount.accountId,
        provider: resolved.publishingAccount.provider,
        label: resolved.channel.name,
        status: resolved.channel.status,
        accountIdentifier: resolved.publishingAccount.accountIdentifier,
      },
    });

    const configForRun = buildManagedPipelineConfig(loadConfig(), runId, resolved);
    void (async () => {
      try {
        if (resolved.channel.channelType === "quiz") {
          const result = await runQuizPipeline(configForRun, async (progress) => {
            await runRepository.updateProgress(runId, {
              stage: progress.stage as any,
              progress: progress.progress,
              message: progress.message,
            }).catch(() => {});
          });
          await runRepository.completeRun(runId, [mapQuizResultToPipeline(result, resolved.channel.name)]);
        } else {
          const results = await runPipeline(configForRun, (progress) => {
            void runRepository.updateProgress(runId, progress);
          });
          await runRepository.completeRun(runId, results);
        }
      } catch (error) {
        await runRepository.failRun(runId, error);
      }
    })();

    logger.info({ adminId, channelId, action: "run" }, "Channel updated");
    return c.json({ runId, status: "processing" }, 202);
  });

  admin.get("/runs", async (c) => {
    // An invalid channelId throws a ZodError, which the app's onError turns into a 400.
    const channelId = channelIdSchema.optional().parse(c.req.query("channelId") || undefined);
    const limit = parsePagingParam(c.req.query("limit"), 20, 1, 100);
    const offset = parsePagingParam(c.req.query("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
    const [runs, total] = await Promise.all([
      runRepository.listRuns(channelId, limit, offset),
      runRepository.countRuns(channelId),
    ]);
    // The body stays a plain array so existing clients keep working; the total rides in a header.
    c.header("X-Total-Count", String(total));
    return c.json(runs);
  });

  admin.get("/runs/:runId", async (c) => {
    const run = await runRepository.getRun(c.req.param("runId"));
    if (!run) {
      return c.json({ error: "Run not found" }, 404);
    }
    return c.json(run);
  });
}



