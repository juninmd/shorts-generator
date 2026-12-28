import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ submit: vi.fn(), pool: vi.fn() }));
vi.mock("../../../src/core/approval/approval-submit.js", () => ({ submitForApproval: m.submit }));
vi.mock("../../../src/core/video-processor.js", () => ({ getVideoDuration: async () => 33 }));
vi.mock("../../../src/core/control-plane-db.js", async (original) => ({ ...(await original<object>()), getOptionalPool: m.pool }));

import { holdQueuedUpload } from "../../../src/core/approval/queued-upload.js";
import { runTopVideoPipeline } from "../../../src/core/pipeline.js";
import { addChannel, testDb } from "./helpers.js";

const job = { videoPath: "/v.mp4", title: "t", description: "d", channelId: "a", config: {} } as never;
beforeEach(() => vi.clearAllMocks());

describe("uploads queued before the channel became manual", () => {
  it("follow the channel's current setting, not the one saved with the job", async () => {
    const db = await testDb();
    m.pool.mockReturnValue(db);
    await addChannel(db, "a");
    expect(await holdQueuedUpload(job)).toBe(false);
    await db.query("UPDATE managed_channels SET approval_mode = 'manual' WHERE id = 'a'");
    expect(await holdQueuedUpload(job)).toBe(true);
    expect(m.submit).toHaveBeenCalledTimes(1);
    expect(m.submit).toHaveBeenCalledWith(expect.objectContaining({ channelId: "a", videoPath: "/v.mp4", durationSec: 33, tags: [], commentText: "" }), {}, db);
    await holdQueuedUpload({ ...(job as object), tags: ["x"], commentText: "oi", config: { managedRun: { channelName: "A" } } } as never);
    expect(m.submit).toHaveBeenLastCalledWith(expect.objectContaining({ channelName: "A", tags: ["x"], commentText: "oi" }), expect.anything(), db);
  });

  it("keep going without a database and for a channel that is not managed", async () => {
    expect(await holdQueuedUpload(job, null)).toBe(false);
    expect(await holdQueuedUpload(job, await testDb())).toBe(false);
    expect(m.submit).not.toHaveBeenCalled();
  });
});

it("generate:top refuses a manual channel instead of publishing the full video", async () => {
  await expect(runTopVideoPipeline({ channels: ["c"], managedRun: { approvalMode: "manual" } } as never)).rejects.toThrow("aprovação manual");
});
