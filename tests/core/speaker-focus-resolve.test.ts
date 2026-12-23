import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { execFile } from "node:child_process";
import fs from "node:fs";
import { CENTER_FOCUS, resolveSpeakerFocus } from "../../src/core/face-framing.js";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { default: { ...actual, existsSync: vi.fn() } };
});

const clip = { startTime: 10, duration: 20 };

function mockExec(result: { stdout: string }) {
  vi.mocked(execFile).mockImplementation((_f: any, _a: any, _o: any, cb?: any) => {
    (cb || _o)(null, { stdout: result.stdout, stderr: "" });
    return {} as any;
  });
}

/** Tracker and static detector answer separately. */
function mockScripts(tracker: string | Error, detector: string | Error) {
  vi.mocked(execFile).mockImplementation((_f: any, args: any, _o: any, cb?: any) => {
    const result = (args as string[])[0]!.endsWith("track_speaker.py") ? tracker : detector;
    if (result instanceof Error) (cb || _o)(result, { stdout: "", stderr: "" });
    else (cb || _o)(null, { stdout: result, stderr: "" });
    return {} as any;
  });
}

describe("resolveSpeakerFocus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ["SPEAKER_FOCUS", "SPEAKER_TRACKING", "WIDE_FALLBACK"].forEach((name) => delete process.env[name]);
    vi.mocked(fs.existsSync).mockReturnValue(true);
  });
  afterEach(() => ["SPEAKER_FOCUS", "SPEAKER_TRACKING", "WIDE_FALLBACK"].forEach((name) => delete process.env[name]));

  it("prefers tracked keyframes", async () => {
    mockExec({ stdout: "[[0.25,0.3]]" });
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: [{ t: 0.25, x: 0.3 }], wide: [] });
  });

  it("passes camera cuts to the keyframe simplifier", async () => {
    mockExec({ stdout: "[[0.25,0.2],[0.75,0.2],[1.25,0.2],[1.75,0.8],[2.25,0.8]]" });
    const { focus } = await resolveSpeakerFocus("in.mp4", clip, [1.5]);
    expect((focus as { t: number }[]).map((f) => f.t)).toContain(1.5);
  });

  it("keeps the shots with nobody to follow wide, unless WIDE_FALLBACK=false", async () => {
    mockExec({ stdout: "[[0.25,0.3],[0.75,null]]" });
    expect((await resolveSpeakerFocus("in.mp4", clip)).wide).toEqual([{ start: 0.5, end: Infinity }]);
    process.env.WIDE_FALLBACK = "false";
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: [{ t: 0.25, x: 0.3 }], wide: [] });
  });

  it("falls back to the static single-position focus", async () => {
    process.env.SPEAKER_TRACKING = "false";
    mockExec({ stdout: "0.6" });
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: 0.6, wide: [] });
  });

  it("shows the whole clip wide when the tracker ran and found nobody, without asking the static detector", async () => {
    mockScripts("[[0.25,null],[0.75,null]]", "0.7");
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: CENTER_FOCUS, wide: [{ start: 0, end: Infinity }] });
    expect(vi.mocked(execFile)).toHaveBeenCalledTimes(1);
  });

  it("uses the static focus, else the centred crop, when the tracker is unavailable", async () => {
    mockScripts(new Error("no cv2"), "0.7");
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: 0.7, wide: [] });
    mockScripts(new Error("no cv2"), new Error("no cv2"));
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: CENTER_FOCUS, wide: [] });
  });

  it("keeps the crop with WIDE_FALLBACK=false and skips everything with SPEAKER_FOCUS=false", async () => {
    mockScripts("[[0.25,null],[0.75,null]]", "0.7");
    process.env.WIDE_FALLBACK = "false";
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: 0.7, wide: [] });
    delete process.env.WIDE_FALLBACK;
    vi.mocked(execFile).mockClear();
    process.env.SPEAKER_FOCUS = "false";
    expect(await resolveSpeakerFocus("in.mp4", clip)).toEqual({ focus: CENTER_FOCUS, wide: [] });
    expect(execFile).not.toHaveBeenCalled();
  });
});
