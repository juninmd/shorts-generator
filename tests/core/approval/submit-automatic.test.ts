import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ submit: vi.fn(), activity: vi.fn() }));
vi.mock("../../../src/core/approval/approval-submit.js", () => ({ submitForApproval: m.submit }));
vi.mock("../../../src/core/approval/channel-activity.js", () => ({ recordChannelActivity: m.activity }));
vi.mock("../../../src/core/video-processor.js", () => ({ getVideoDuration: async () => 33 }));

import { holdQuizForApproval, submitCutForApproval } from "../../../src/core/approval/submit-automatic.js";

const quiz = { tema: "Geografia", titulo_youtube: "Capitais", hook: "h", perguntas: [{ pergunta: "P?", opcoes: { A: "a", B: "b", C: "c", D: "d" }, resposta_correta: "A" }], fato_curioso: "f", tags: ["quiz"] } as never;
const hold = (managedRun?: object, watermarkText = "") => holdQuizForApproval(quiz, "/q.mp4", "job", { managedRun, watermarkText } as never);

beforeEach(() => vi.clearAllMocks());

describe("holdQuizForApproval", () => {
  it("lets channels in production publish as before, unless they were set to manual", async () => {
    expect(await hold()).toBe(false);
    expect(await hold({ channelId: "akitemquiz" })).toBe(false);
    expect(await hold({ channelId: "akitemquiz", approvalMode: "auto" })).toBe(false);
    expect(m.submit).not.toHaveBeenCalled();
    expect(m.activity).toHaveBeenCalledTimes(2);
  });

  it("holds the quiz of a manual channel", async () => {
    expect(await hold({ channelId: "akitemquiz", channelName: "Quiz", approvalMode: "manual" }, "@akitemquiz")).toBe(true);
    expect(await hold({ channelId: "akitemquiz", approvalMode: "manual" })).toBe(true);
    expect(m.submit).toHaveBeenCalledWith(expect.objectContaining({ channelId: "akitemquiz", flow: "quiz", durationSec: 33, videoPath: "/q.mp4" }), expect.anything());
  });
});

describe("submitCutForApproval", () => {
  it("keeps the source in the comment, also without a managed channel", async () => {
    const short = { outputPath: "/c.mp4", clip: { duration: 20 } } as never;
    await submitCutForApproval(short, { title: "T", description: "D", tags: [] }, "https://youtu.be/x", {} as never);
    expect(m.submit.mock.calls[0]![0]).toMatchObject({ channelId: "global", flow: "cuts", durationSec: 20 });
    expect(m.submit.mock.calls[0]![0].commentText).toContain("https://youtu.be/x");
  });
});
