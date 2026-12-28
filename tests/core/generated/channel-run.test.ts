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
    const { video: made } = await generateForChannel(flow("achados", "day"), config, history, options);
    expect(history.add).toHaveBeenCalledWith("achados:day", "assunto", "T");
    expect(made).toMatchObject({ channelId: "c1", channelName: "Canal", flow: "achados" });
    expect(made.redo).toEqual(["--flow", "achados", "--managed-channel", "c1", "--format", "day", "--topic", "assunto"]);
    expect(made.videoPath).toMatch(/^\//);
  });

  it("a free-topic video is redone with a new topic, since its title is already used", async () => {
    const { video: made } = await generateForChannel(flow("dev", "practice"), {} as never, { recent: vi.fn(), add: vi.fn() }, { ...options, now: new Date(0) });
    expect(made.redo).not.toContain("--topic");
    expect(made.channelId).toBe("local");
  });

  it("an episode counts as made only after its delivery, so a failed one is not skipped", async () => {
    const history = { recent: vi.fn(), add: vi.fn() };
    const { delivered } = await generateForChannel({ ...flow("game", "episode"), ordered: FLOWS.game.ordered }, {} as never, history, options);
    expect(history.add).not.toHaveBeenCalled();
    await delivered();
    expect(history.add).toHaveBeenCalledWith("game:episode", "assunto", "T");
    const other = await generateForChannel(flow("dev", "repo"), {} as never, history, options);
    await other.delivered();
    expect(history.add).toHaveBeenCalledTimes(2);
  });

  it("another take is not compared with the take it replaces", async () => {
    const items = [{ flow: "f", key: "a/b", title: "Velho", createdAt: "" }, { flow: "f", key: "c", title: "Outro", createdAt: "" }];
    const history = { recent: vi.fn(async () => items), add: vi.fn() };
    const redo = flow("dev", "repo");
    await generateForChannel(redo, {} as never, history, { ...options, topic: "a/b" });
    const seen = vi.mocked(redo.run).mock.calls[0]![0].history;
    expect(await seen.recent()).toEqual([items[1]]);
    await seen.add("f", "k", "t");
    expect(history.add).toHaveBeenLastCalledWith("f", "k", "t");
  });

  it("delivers with the idle limit of the flow", async () => {
    await deliverChannelVideo(FLOWS.game, video as never, {} as never);
    expect(m.deliver).toHaveBeenCalledWith(video, {}, 74);
  });
});
