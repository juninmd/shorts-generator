

import { Hono } from "hono";
import { cors } from "hono/cors";
import { nanoid } from "nanoid";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { loadConfig } from "../core/config.js";
import { runPipeline } from "../core/pipeline.js";
import { logger } from "../core/logger.js";
import { assertPublicUrl } from "../core/network-policy.js";
import { videoFileResponse } from "./video-response.js";
import { cancelJob } from "../core/run-context.js";
import { startJob } from "./job-runner.js";
import { registerAdminRoutes } from "./admin-routes.js";
import { registerDashboardRoutes } from "./dashboard-routes.js";
import { registerSocialMediaRoutes } from "./social-media-routes.js";
import { registerYoutubeOAuthRoutes } from "./youtube-oauth-routes.js";
import { createApiTokenMiddleware } from "./auth-middleware.js";
import {
  createJob,
  getJob,
  updateJobProgress,
  completeJob,
  failJob,
  listJobs,
  getAllShorts,
  deleteJob,
} from "./job-store.js";

export const app = new Hono();

const apiAllowedOrigins = (process.env.ADMIN_ALLOWED_ORIGINS ?? "http://localhost:5173")
  .split(",").map((o) => o.trim()).filter(Boolean);
app.use("/api/*", cors({ origin: apiAllowedOrigins }));

// Generation and the job/short listings are operator surfaces: without a token
// anyone on the network could trigger downloads, uploads and cost.
const requireAdmin = createApiTokenMiddleware();
app.use("/api/generate", requireAdmin);
app.use("/api/jobs", requireAdmin);
app.use("/api/jobs/*", requireAdmin);
app.use("/api/shorts", requireAdmin);
app.use("/api/shorts/*", requireAdmin);

const GenerateBodySchema = z.object({
  urls: z.array(z.string().url()).optional().default([]),
  channels: z.array(z.string()).optional().default([]),
  videoLimit: z.number().int().positive().max(50).optional().default(3),
});

/** Video and clip ids are nanoid-like; anything else is a traversal attempt. */
const SAFE_PATH_ID = /^[A-Za-z0-9_-]{1,64}$/;

app.get("/api/health", (c) => c.json({ status: "ok", timestamp: new Date().toISOString() }));

app.post("/api/generate", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Malformed JSON body" }, 400);
  }
  const parsed = GenerateBodySchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: "Invalid request", details: parsed.error.flatten() }, 400);
  }

  const { urls, channels, videoLimit } = parsed.data;

  try {
    // `channels` accepts a URL as well as a handle; a URL must be public too,
    // otherwise yt-dlp turns the endpoint into an SSRF primitive.
    await Promise.all([
      ...urls.map((url) => assertPublicUrl(url)),
      ...channels
        .filter((channel) => /^https?:\/\//i.test(channel))
        .map((channel) => assertPublicUrl(channel)),
    ]);
  } catch {
    return c.json({ error: "Only public http(s) URLs are accepted" }, 400);
  }

  if (urls.length === 0 && channels.length === 0) {
    return c.json({ error: "Provide at least one url or channel" }, 400);
  }

  const jobId = nanoid(12);
  const config = loadConfig({ specificUrls: urls, channels, videoLimit });

  await createJob(jobId);
  startJob(jobId, config);

  return c.json({ jobId, status: "processing" }, 202);
});

app.get("/api/jobs/:jobId", async (c) => {
  const { jobId } = c.req.param();
  const job = await getJob(jobId);

  if (!job) {
    return c.json({ error: "Job not found" }, 404);
  }

  return c.json({
    jobId,
    status: job.status,
    progress: job.progress,
    results: job.status === "completed" ? job.results : undefined,
    createdAt: job.createdAt,
  });
});

app.get("/api/jobs", async (c) => {
  return c.json(await listJobs());
});

app.delete("/api/jobs/:jobId", async (c) => {
  const { jobId } = c.req.param();
  const job = await getJob(jobId);

  if (!job) {
    return c.json({ error: "Job not found" }, 404);
  }

  cancelJob(jobId);
  await deleteJob(jobId);

  return c.json({ status: "deleted" });
});

app.get("/api/shorts/:videoId/:clipId", async (c) => {
  const { videoId, clipId } = c.req.param();
  // Hono decodes params: reject separators before they reach the filesystem.
  if (!SAFE_PATH_ID.test(videoId) || !SAFE_PATH_ID.test(clipId)) {
    return c.json({ error: "Short not found" }, 404);
  }
  const config = loadConfig();
  const outputRoot = path.resolve(config.outputDir);
  const filePath = path.resolve(outputRoot, videoId, `${clipId}.mp4`);

  if (!filePath.startsWith(outputRoot + path.sep) || !fs.existsSync(filePath)) {
    return c.json({ error: "Short not found" }, 404);
  }

  return videoFileResponse(filePath, {
    "Content-Disposition": `attachment; filename="${clipId}.mp4"`,
  });
});

app.get("/api/shorts", async (c) => {
  return c.json(await getAllShorts());
});

registerAdminRoutes(app);
registerDashboardRoutes(app);
registerYoutubeOAuthRoutes(app);
registerSocialMediaRoutes(app);



