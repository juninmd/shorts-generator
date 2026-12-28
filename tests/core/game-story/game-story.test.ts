import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ scene: vi.fn(), music: vi.fn(), image: vi.fn() }));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../src/core/generated/scene-short.js", () => ({ renderSceneShort: m.scene }));
vi.mock("../../../src/core/generated/music-beds.js", () => ({ musicFor: m.music }));
vi.mock("../../../src/core/generated/safe-media.js", () => ({ downloadImage: m.image }));

import { gameFlow, nextStory, storyKey } from "../../../src/core/game-story/game-flow.js";
import { sceneVisuals } from "../../../src/core/game-story/game-media.js";
import { loadGames } from "../../../src/core/game-story/game-types.js";
import { countWords, hasUrl } from "../../../src/core/generated/scene-script.js";
import { context } from "../generated/fixtures.js";

const [halfLife] = loadGames();
const game = halfLife!;
const done = (keys: string[]) => keys.map((key) => ({ flow: "game:episode", key, title: key, createdAt: "" }));
let dir: string;

beforeEach(() => {
  vi.resetAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "game-"));
  vi.stubEnv("GAME_MEDIA_DIR", dir);
  m.scene.mockResolvedValue({ outputPath: "/o.mp4", durationSec: 50, silent: false });
  m.image.mockImplementation(async (_url: string, _dir: string, tag: string) => `/cache/${tag}.jpg`);
});
afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }); });

describe("reviewed scripts", () => {
  it.each(loadGames().flatMap((g) => g.episodes.map((e) => [`${g.id}/${e.id}`, e] as const)))("%s fits a short and warns about spoilers", (_, episode) => {
    const words = episode.scenes.reduce((sum, scene) => sum + countWords(scene.narration), 0);
    // Above this the narration passes 60 seconds, where any Content ID claim blocks a Short.
    expect(words).toBeLessThanOrEqual(140);
    expect(episode.scenes[0]!.role).toBe("hook");
    expect(episode.scenes.at(-1)!.role).toBe("cta");
    expect(episode.scenes[0]!.narration).toMatch(/spoiler/i);
    expect(episode.scenes.some((scene) => hasUrl(scene.narration))).toBe(false);
  });
});

describe("nextStory", () => {
  it("tells the parts in order, then the whole story, and stops instead of repeating", () => {
    const keys = game.episodes.map((episode) => `half-life/${episode.id}`);
    expect(storyKey(nextStory([game], []))).toBe(keys[0]);
    expect(storyKey(nextStory([game], done(keys.slice(0, 1))))).toBe(keys[1]);
    expect(storyKey(nextStory([game], done(keys)))).toBe("half-life/completo");
    expect(() => nextStory([game], done([...keys, "half-life/completo"]))).toThrow("adicione outro jogo");
    expect(storyKey(nextStory([game], done(keys), keys[2]))).toBe(keys[2]);
    expect(() => nextStory([game], [], "doom/01")).toThrow(/não existe.*Use: .*half-life\/completo/);
  });
});

describe("sceneVisuals", () => {
  const episode = game.episodes[0]!;

  it("prefers the owner's recordings, clips first, matched by tag", async () => {
    const own = path.join(dir, "half-life");
    fs.mkdirSync(own);
    for (const file of ["trem.png", "trem-2.mp4", "tremor.png", "notas.txt"]) fs.writeFileSync(path.join(own, file), "");
    const { visuals } = await sceneVisuals(game, episode, "/cache");
    expect(visuals[0]!.map((v) => path.basename(v.file!))).toEqual(["trem-2.mp4", "trem.png"]);
    expect(visuals[3]![0]!.file).toBe("/cache/traje.jpg");
  });

  it("reframes a picture that comes back, downloads it once and reports scenes without any", async () => {
    vi.stubEnv("GAME_MEDIA_DIR", "");
    const { visuals, missing } = await sceneVisuals(game, episode, "/cache");
    const crops = visuals.flat().filter((v) => v.file === "/cache/traje.jpg").map((v) => JSON.stringify(v.crop));
    expect(new Set(crops).size).toBeGreaterThan(1);
    expect(m.image.mock.calls.filter(([, , tag]) => tag === "traje")).toHaveLength(1);
    expect(missing).toEqual([]);
    m.image.mockRejectedValueOnce("404").mockRejectedValue(new Error("404"));
    const offline = await sceneVisuals(game, episode, "/cache");
    expect(offline.missing).toHaveLength(episode.scenes.length);
    expect(offline.visuals[0]).toEqual([{ file: null }]);
  });
});

describe("gameFlow", () => {
  it("renders a vertical episode with part number, spoiler notice and rights", async () => {
    const { video, topic } = await gameFlow.run(context());
    expect(topic).toBe("half-life/01-chegada");
    expect(m.scene.mock.calls[0]![0].badge).toBe("HALF-LIFE · PARTE 1 DE 8");
    expect(m.scene.mock.calls[0]![1]).toMatchObject({ width: 1080, height: 1920 });
    expect(video).toMatchObject({ upload: { categoryId: "20" }, warnings: [] });
    for (const part of ["Parte 1 de 8", "spoilers", "Valve"]) expect(video.description).toContain(part);
  });

  it("joins every part into one wide video without the cliffhangers in the middle", async () => {
    m.scene.mockResolvedValue({ outputPath: "/o.mp4", durationSec: 400, silent: true });
    m.image.mockRejectedValue(new Error("404"));
    const { video, format } = await gameFlow.run(context({ topic: "half-life/completo" }));
    expect(format).toBe("completo");
    const [{ scenes }, options] = m.scene.mock.calls[0]!;
    expect(scenes.filter((s: { role: string }) => s.role === "cta")).toHaveLength(1);
    expect(options).toMatchObject({ width: 1920, height: 1080 });
    expect(video.description).not.toContain("#shorts");
    expect(video.warnings!.join()).toContain("Sem voz");
    expect(video.warnings!.join()).not.toContain("60 s");
  });
});
