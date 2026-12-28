import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ ffmpeg: vi.fn(), comic: vi.fn(), narrate: vi.fn(), voice: vi.fn(() => ({ edgeVoice: "voz" })) }));
vi.mock("../../../src/core/ffmpeg-run.js", () => ({ runFfmpeg: m.ffmpeg }));
vi.mock("../../../src/core/comic/comic-pipeline.js", () => ({ runComicPipeline: m.comic }));
vi.mock("../../../src/core/animated/narration.js", () => ({
  resolveNarrationConfig: m.voice, narrateAnimatedChapters: m.narrate,
}));

import { DEFAULT_BRAND } from "../../../src/core/brand-template.js";
import { renderSceneShort, sceneSubtitles, type SceneShort } from "../../../src/core/generated/scene-short.js";
import { paceVisuals, renderSceneClip, sceneClipArgs } from "../../../src/core/generated/scene-video.js";

const size = { width: 1080, height: 1920 };
const chapter = (over = {}) => ({ id: "s1", title: "t", imagePath: "", narrationText: "n", audioPath: "/a.mp3", durationSec: 4, words: [], ...over }) as never;
const filterOf = (args: string[]) => args[args.indexOf("-filter_complex") + 1]!;

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("sceneClipArgs", () => {
  it("moves a photo visibly but keeps the edges of a card with text on screen", () => {
    const zoom = (visual: object) => Number(/z='1\+([\d.]+)\*/.exec(sceneClipArgs(chapter(), [visual as never], "/o.mp4", size).join(" "))![1]);
    expect(zoom({ file: "/p.png" })).toBeGreaterThan(zoom({ file: "/p.png", whole: true }));
    expect(zoom({ file: "/p.png", whole: true })).toBeLessThan(0.1);
  });

  it("shows stills, clips, GIFs and the plain backdrop, sharing the time equally", () => {
    const args = sceneClipArgs(chapter(), [{ file: "/p.png" }, { file: "/c.mp4", startSec: 7 }, { file: "/d.mp4" }, { file: "/g.GIF" }, { file: null }], "/o.mp4", size);
    expect(args.filter((a) => a === "0.800")).toHaveLength(4);
    expect(args.slice(args.indexOf("-ss"), args.indexOf("-ss") + 2)).toEqual(["-ss", "7"]);
    expect(args).toContain("-ignore_loop");
    expect(args.join(" ")).toContain("gradients=s=1080x1920");
    expect(filterOf(args)).toContain("concat=n=5");
    expect(filterOf(args).match(/zoompan/g)).toHaveLength(1);
    expect(args).toContain("/a.mp3");
  });

  it("keeps an audio stream when the voice failed, or the final concat loses the other scenes", () => {
    expect(sceneClipArgs(chapter({ audioPath: "" }), [{ file: null }], "/o.mp4", size).join(" ")).toContain("anullsrc");
  });

  it("fills the whole vertical screen with a cropped picture, sliding towards the side it hides", () => {
    const full = (visual: object) => filterOf(sceneClipArgs(chapter(), [visual as never], "/o", size));
    const left = full({ file: "/p.png", crop: { x: 0, zoom: 1 } });
    expect(left).toContain("crop=2160:3840:'(iw-ow)*(0.000+0.24*n/120)'");
    expect(left).toContain("scale=1080:1920");
    // Without it the 1/25 time base of a still drops 5 frames a second and the slide judders.
    expect(left).toContain("settb=1/30,setpts=N,");
    expect(left).not.toMatch(/gblur|overlay/);
    expect(full({ file: "/p.png", crop: { x: 1, zoom: 1.5 } })).toContain("(iw-ow)*(1.000-0.24*n/120)");
    expect(full({ file: "/c.mp4", crop: { x: 0.5, zoom: 1 } })).toContain("crop=1080:1920:'(iw-ow)*0.5'");
  });

  it("crops only when asked, and fills a 16:9 screen too, enlarged so the slide is visible", () => {
    expect(filterOf(sceneClipArgs(chapter(), [{ file: "/p.png" }], "/o", size))).toContain("force_original_aspect_ratio=decrease");
    const onWide = (visual: object) => filterOf(sceneClipArgs(chapter(), [visual as never], "/o", { width: 1920, height: 1080 }));
    expect(onWide({ file: "/p.png" })).toContain("scale=1728:778:force_original_aspect_ratio=decrease");
    const wide = onWide({ file: "/p.png", crop: { x: 0.2, zoom: 1 } });
    // A close-up hides far more of the picture, but may not slide faster.
    const close = Number(/\+([\d.]+)\*n/.exec(onWide({ file: "/p.png", crop: { x: 0.2, zoom: 2.1 } }))![1]);
    expect(close * (1.12 * 1.66 - 1)).toBeLessThan(0.15);
    expect(wide).toContain("crop=3840:2160:'(iw-ow)*(0.000+0.8*n/120)'");
    expect(Number(/scale=(\d+)/.exec(wide)![1])).toBeGreaterThan(3840 * 1.1);
    expect(wide).not.toMatch(/gblur|overlay/);
  });
});

describe("paceVisuals", () => {
  it("cuts to a close-up when one still would stay frozen for long, except for charts and moving pictures", () => {
    expect(paceVisuals([{ file: "/p.png" }], 4)).toHaveLength(1);
    expect(paceVisuals([{ file: "/p.png" }], 9)[1]).toMatchObject({ file: "/p.png", crop: { x: 0.5, zoom: 1.45 } });
    expect(paceVisuals([{ file: "/p.png", crop: { x: 0.1, zoom: 1 } }], 9)[1]!.crop!.x).toBeCloseTo(0.9);
    for (const fixed of [{ file: "/p.png", whole: true }, { file: "/c.mp4" }, { file: "/g.gif" }, { file: null }]) {
      expect(paceVisuals([fixed], 9)).toEqual([fixed]);
    }
  });
});

describe("renderSceneShort", () => {
  const short: SceneShort = {
    id: "x", title: "T", badge: "PARTE 1", brand: "game-talk-arena",
    scenes: (["hook", "body", "cta"] as const).map((role) => ({ role, heading: `${role} tela`, narration: "fala", visuals: [{ file: null }] })),
  };
  const clip = { duration: 30, title: "T", transcript: [0, 10, 20].map((start) => ({ start, end: start + 10, text: "fala aqui" })), words: [] } as never;

  it("adds badge and headings on vertical video only", () => {
    const vertical = sceneSubtitles(short, clip, size, DEFAULT_BRAND);
    expect(vertical).toContain("PARTE 1");
    expect(vertical).toContain("HOOK TELA");
    // The dark bands come before every other event, or they would cover the captions.
    expect(vertical.split("\n").findIndex((l) => l.includes("\\blur80"))).toBe(vertical.split("\n").findIndex((l) => l.startsWith("Dialogue")));
    const wide = sceneSubtitles(short, clip, { width: 1920, height: 1080 }, DEFAULT_BRAND);
    expect(wide).not.toContain("HOOK TELA");
    // Only the captions need a dark band there.
    expect(wide.match(/blur80/g)).toHaveLength(1);
  });

  it("wires voice, pictures and captions of each scene into the engine", async () => {
    m.comic.mockResolvedValue({ outputPath: "/o" });
    await renderSceneShort(short, { ...size, outputDir: "/out", musicPath: "/m.mp3" });
    const [book, options] = m.comic.mock.calls[0]!;
    expect(book.chapters.map((c: { id: string }) => c.id)).toEqual(["s1", "s2", "s3"]);
    options.narrate([], "/d");
    expect(m.narrate).toHaveBeenCalledWith([], "/d", { edgeVoice: "voz" });
    await options.renderChapter(chapter({ id: "s2" }), "/clip.mp4");
    expect(m.ffmpeg).toHaveBeenCalledWith(expect.arrayContaining(["/clip.mp4"]), expect.objectContaining({ outputPath: "/clip.mp4" }));
    expect(options.buildSubtitles(clip)).toContain("PARTE 1");
  });

  it("starts with the voice of the channel, unless the environment picks another", async () => {
    await renderSceneShort({ ...short, firstVoice: "edge" }, { ...size, outputDir: "/out" });
    expect(m.voice).toHaveBeenLastCalledWith(expect.objectContaining({ ANIMATED_VOICE: "edge" }));
    vi.stubEnv("ANIMATED_VOICE", "kokoro");
    await renderSceneShort({ ...short, firstVoice: "edge" }, { ...size, outputDir: "/out" });
    expect(m.voice).toHaveBeenLastCalledWith(expect.objectContaining({ ANIMATED_VOICE: "kokoro" }));
  });

  it("renders through ffmpeg", async () => {
    await renderSceneClip(chapter(), [{ file: null }], "/o.mp4", size);
    expect(m.ffmpeg).toHaveBeenCalledTimes(1);
  });
});
