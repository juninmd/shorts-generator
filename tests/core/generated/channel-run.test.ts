import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ deliver: vi.fn() }));
vi.mock("../../../src/core/approval/deliver-video.js", () => ({ deliverVideo: m.deliver }));

import { deliverChannelVideo, FLOWS, generateForChannel } from "../../../src/core/generated/channel-run.js";
import type { Flow } from "../../../src/core/generated/flow-types.js";

const video = { videoPath: "out/v.mp4", durationSec: 1, title: "T", description: "", tags: [], commentText: "" };
const flow = (name: Flow["name"], format: string): Flow => ({ name, idleAfterHours: 26, run: vi.fn(async () => ({ video, format, topic: "assunto" })) });
const options = { write: vi.fn() as never };

beforeEach(() => vi.clearAllMocks());

describe("generateForChannel", () => {
  it("remembers the subject and hands over the arguments that make another take", async () => {
    const history = { recent: vi.fn(), add: vi.fn() };
    const config = { managedRun: { channelId: "c1", channelName: "Canal" } } as never;
    const made = await generateForChannel(flow("achados", "day"), config, history, options);
    expect(history.add).toHaveBeenCalledWith("achados:day", "assunto", "T");
    expect(made).toMatchObject({ channelId: "c1", channelName: "Canal", flow: "achados" });
    expect(made.redo).toEqual(["--flow", "achados", "--managed-channel", "c1", "--format", "day", "--topic", "assunto"]);
    expect(made.videoPath).toMatch(/^\//);
  });

  it("a free-topic video is redone with a new topic, since its title is already used", async () => {
    const made = await generateForChannel(flow("dev", "practice"), {} as never, { recent: vi.fn(), add: vi.fn() }, { ...options, now: new Date(0) });
    expect(made.redo).not.toContain("--topic");
    expect(made.channelId).toBe("local");
  });

  it("delivers with the idle limit of the flow", async () => {
    await deliverChannelVideo(FLOWS.game, video as never, {} as never);
    expect(m.deliver).toHaveBeenCalledWith(video, {}, 74);
  });
});
