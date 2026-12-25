import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import { MAX_CONSECUTIVE_FAILURES, runBatch } from "../../../src/core/tiktok-studio/studio-batch.js";
import { loadFailures, loadUploaded, studioFiles, type Failures, type StudioFiles } from "../../../src/core/tiktok-studio/studio-files.js";
import type { UploadPlan } from "../../../src/core/tiktok-studio/studio-plan.js";
import { SessionExpiredError, UnconfirmedPublishError } from "../../../src/core/tiktok-studio/studio-publisher.js";
import path from "node:path";

const planOf = (videos: string[], failures: Failures = {}): UploadPlan =>
  ({ ready: videos.map((video) => ({ video, caption: `legenda ${video}` })), waiting: [], invalid: [], uploaded: new Set(), failures });

describe("runBatch", () => {
  let files: StudioFiles;
  beforeEach(() => {
    files = studioFiles(fs.mkdtempSync(path.join(os.tmpdir(), "studio-batch-")));
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(files.dir, { recursive: true, force: true });
  });

  it("keeps going after a failure and only records the confirmed videos", async () => {
    const result = await runBatch(planOf(["a.mp4", "b.mp4", "c.mp4", "d.mp4"]), files, async (video, caption) => {
      expect(caption).toBe(`legenda ${video}`);
      if (video === "b.mp4") throw new UnconfirmedPublishError("sem confirmação");
      if (video === "c.mp4") throw "upload travou";
    }, 0);
    expect(result).toEqual({ published: ["a.mp4", "d.mp4"], failed: ["b.mp4", "c.mp4"] });
    expect([...await loadUploaded(files)]).toEqual(["a.mp4", "d.mp4"]);
    expect(await loadFailures(files)).toMatchObject({
      "b.mp4": { status: "unconfirmed", reason: "sem confirmação" },
      "c.mp4": { status: "failed", reason: "upload travou" },
    });
  });

  it("a run killed between the click and the confirmation never resends the video", async () => {
    let onDisk: Failures = {};
    await runBatch(planOf(["a.mp4"]), files, async (_video, _caption, aboutToPublish) => {
      await aboutToPublish();
      onDisk = await loadFailures(files); // what would be left if the process died here
    }, 0);
    expect(onDisk["a.mp4"]?.status).toBe("unconfirmed");
    expect(await loadFailures(files)).toEqual({});
  });

  it("clears the old failure when a retry is published", async () => {
    await runBatch(planOf(["a.mp4"], { "a.mp4": { status: "failed", reason: "rede", at: "t" } }), files, async () => undefined, 0);
    expect(await loadFailures(files)).toEqual({});
  });

  it("stops at once when the session expired, without blaming the video", async () => {
    const publish = vi.fn().mockRejectedValue(new SessionExpiredError("sessão expirada"));
    const result = await runBatch(planOf(["a.mp4", "b.mp4"]), files, publish);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ published: [], failed: [], stopped: "sessão expirada" });
  });

  it("stops after repeated failures instead of burning through the folder", async () => {
    const videos = Array.from({ length: 10 }, (_, i) => `${i}.mp4`);
    const result = await runBatch(planOf(videos), files, async () => { throw new Error("botão sumiu"); }, 0);
    expect(result.failed).toHaveLength(MAX_CONSECUTIVE_FAILURES);
    expect(result.stopped).toMatch(/falhas seguidas/);
  });
});
