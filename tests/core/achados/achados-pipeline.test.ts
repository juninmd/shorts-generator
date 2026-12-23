import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildAchadosSubtitles, resolveAchadosScript, runAchadosPipeline } from "../../../src/core/achados/achados-pipeline.js";
import { generateAchadosScript } from "../../../src/core/achados/achados-llm.js";
import { buildAchadosBook } from "../../../src/core/achados/achados-media.js";
import { runComicPipeline } from "../../../src/core/comic/comic-pipeline.js";
import { DEFAULT_BRAND } from "../../../src/core/brand-template.js";
import { DEMO_PRODUCT } from "../../../src/core/achados/achados-demo.js";
import { logger } from "../../../src/core/logger.js";
import { product, script } from "./achados-fixture.js";

vi.mock("../../../src/core/achados/achados-llm.js", () => ({ generateAchadosScript: vi.fn() }));
vi.mock("../../../src/core/achados/achados-media.js", () => ({ buildAchadosBook: vi.fn() }));
vi.mock("../../../src/core/comic/comic-pipeline.js", () => ({ runComicPipeline: vi.fn() }));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("nanoid", () => ({ nanoid: () => "abc123" }));

const config = { tempDir: "/t", outputDir: "/o", verticalWidth: 1080, verticalHeight: 1920 } as any;
const demo = { ...DEMO_PRODUCT, media: ["/m/a.png"] };

describe("achados pipeline", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses the LLM script when asked and it validates", async () => {
    vi.mocked(generateAchadosScript).mockResolvedValue(script());
    expect(await resolveAchadosScript(product(), config, true)).toEqual({ script: script(), source: "llm" });
  });

  it("falls back to the honest template when the LLM fails", async () => {
    vi.mocked(generateAchadosScript).mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce("boom");
    expect((await resolveAchadosScript(demo, config, true)).source).toBe("template");
    expect((await resolveAchadosScript(demo, config, true)).source).toBe("template");
    expect(logger.warn).toHaveBeenNthCalledWith(1, { error: "offline" }, expect.any(String));
    expect(logger.warn).toHaveBeenNthCalledWith(2, { error: "boom" }, expect.any(String));
  });

  it("refuses a template that fails the gate instead of rendering it", async () => {
    await expect(resolveAchadosScript(product({ features: ["cabe", "leve"] }), config, false)).rejects.toThrow(/narração com/);
    expect(generateAchadosScript).not.toHaveBeenCalled();
  });

  it("adds the disclosure badge and headings to the brand captions, without the brand hook/CTA cards", () => {
    const s = script();
    const clip = {
      id: "x", videoId: "x", title: "T", description: "T", startTime: 0, endTime: 30, duration: 30, viralScore: 0,
      reason: "r", hashtags: [], words: [{ word: "Seu", start: 0, end: 0.4 }],
      transcript: s.scenes.map((scene, i) => ({ start: i * 5, end: i * 5 + 5, text: scene.narration })),
    } as any;
    const ass = buildAchadosSubtitles(s, { ...DEFAULT_BRAND, cta: "Siga" }, "wm")(clip);
    expect(ass).toContain("PUBLICIDADE · LINK DE AFILIADO");
    expect(ass).toContain("CAFÉ FRIO?");
    expect(ass).toContain(",Watermark,,0,0,0,,wm");
    expect(ass).not.toContain(",Hook,,");
    expect(ass).not.toContain(",Cta,,");
    expect(ass.endsWith("\n")).toBe(true);
    expect(buildAchadosSubtitles(s, DEFAULT_BRAND)({ ...clip, duration: 10 })).toContain("0:00:10.00");
  });

  it("renders the book with music and writes the publish copy next to the video", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "achados-pipe-"));
    const outputPath = path.join(dir, "achados-demo.mp4");
    vi.mocked(buildAchadosBook).mockResolvedValue({ id: "achados-demo", title: "T", chapters: [] });
    vi.mocked(runComicPipeline).mockImplementation(async (_book, cfg) => {
      expect(cfg.buildSubtitles!({ duration: 5, transcript: [], words: [], title: "T" } as any)).toContain("PUBLICIDADE");
      return { id: "r", bookTitle: "T", outputPath, subtitlePath: "s.ass", durationSec: 30, chapters: 6 };
    });
    const result = await runAchadosPipeline(demo, config, { ttsVoice: "v", useLlm: false, musicPath: "bgm.mp3", watermarkText: "wm" });
    expect(buildAchadosBook).toHaveBeenCalledWith("achados-demo", expect.any(Object), ["/m/a.png"], path.join("/t", "achados", "achados-demo"));
    expect(runComicPipeline).toHaveBeenCalledWith(expect.any(Object), expect.objectContaining({
      outputDir: "/o", ttsVoice: "v", musicPath: "bgm.mp3", verticalWidth: 1080, verticalHeight: 1920,
    }));
    expect(result).toMatchObject({ scriptSource: "template", copyPath: path.join(dir, "achados-demo.publish.json") });
    const copy = JSON.parse(fs.readFileSync(result.copyPath, "utf-8"));
    expect(copy.description.startsWith("Publicidade · link de afiliado")).toBe(true);
    expect(copy).toMatchObject({ affiliateUrl: "https://exemplo.com/produto-demo", videoPath: outputPath, scriptSource: "template" });
  });

  it("names the output after a random id when the product has none", async () => {
    vi.mocked(generateAchadosScript).mockResolvedValue(script());
    vi.mocked(buildAchadosBook).mockResolvedValue({ id: "achados-abc123", title: "T", chapters: [] });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "achados-pipe-"));
    vi.mocked(runComicPipeline).mockResolvedValue({ id: "r", bookTitle: "T", outputPath: path.join(dir, "v.mp4"), subtitlePath: "s", durationSec: 1, chapters: 1 });
    const result = await runAchadosPipeline(product(), config, { ttsVoice: "v", useLlm: true });
    expect(buildAchadosBook).toHaveBeenCalledWith("achados-abc123", script(), product().media, expect.any(String));
    expect(result.scriptSource).toBe("llm");
  });
});
