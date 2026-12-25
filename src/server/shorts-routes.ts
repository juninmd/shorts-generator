import fs from "node:fs";
import path from "node:path";
import type { Hono } from "hono";
import { loadConfig } from "../core/config.js";
import { getAllShorts } from "./job-store.js";
import { videoFileResponse } from "./video-response.js";

/** Video and clip ids are nanoid-like; anything else is a traversal attempt. */
const SAFE_PATH_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function registerShortsRoutes(app: Hono): void {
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
    }, c.req.header("range"));
  });

  app.get("/api/shorts", async (c) => {
    return c.json(await getAllShorts());
  });
}
