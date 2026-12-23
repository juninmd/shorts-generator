import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ACHADOS_USAGE, runAchadosCommand } from "../../src/cli-commands/cli-achados.js";
import { runAchadosPipeline } from "../../src/core/achados/achados-pipeline.js";
import { buildDemoProduct } from "../../src/core/achados/achados-demo.js";
import { pickBackgroundMusic } from "../../src/core/audio-ducking.js";

vi.mock("../../src/core/config.js", () => ({ loadConfig: vi.fn(() => ({ tempDir: "/t" })) }));
vi.mock("../../src/core/achados/achados-pipeline.js");
vi.mock("../../src/core/achados/achados-demo.js");
vi.mock("../../src/core/audio-ducking.js");
vi.mock("../../src/core/logger.js", () => ({ logger: { info: vi.fn() } }));

const productJson = {
  name: "Garrafa", category: "Cozinha", affiliateUrl: "https://exemplo.com/produto-demo",
  media: ["a.png"], features: ["mantém quente", "cabe no carro"],
};

describe("cli-achados", () => {
  const originalEnv = process.env;
  let logSpy: any;
  let exitSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.COMIC_TTS_VOICE;
    delete process.env.COMIC_WATERMARK_TEXT;
    vi.mocked(pickBackgroundMusic).mockReturnValue(null);
    vi.mocked(buildDemoProduct).mockResolvedValue({ name: "demo" } as any);
    vi.mocked(runAchadosPipeline).mockResolvedValue({ outputPath: "o.mp4", durationSec: 28.4, chapters: 6, scriptSource: "llm", copyPath: "o.publish.json" } as any);
    exitSpy = vi.spyOn(process, "exit").mockImplementation((() => { throw new Error("exit"); }) as any);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("prints usage and exits without --demo or --product", async () => {
    await expect(runAchadosCommand(["generate:achados", "--product"])).rejects.toThrow("exit");
    expect(logSpy).toHaveBeenCalledWith(ACHADOS_USAGE);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("renders the fictional demo offline with the template script", async () => {
    await runAchadosCommand(["generate:achados", "--demo"]);
    expect(buildDemoProduct).toHaveBeenCalledWith(path.join("/t", "achados-demo-media"));
    expect(runAchadosPipeline).toHaveBeenCalledWith({ name: "demo" }, { tempDir: "/t" }, {
      ttsVoice: "pt-BR-AntonioNeural", useLlm: false, musicPath: undefined, watermarkText: undefined,
    });
    expect(logSpy).toHaveBeenCalledWith("Short gerado: o.mp4 (28.4s, 6 cenas, roteiro: llm)");
    expect(logSpy).toHaveBeenCalledWith("Título, descrição e comentário fixado: o.publish.json");
  });

  it("reads a product JSON (media relative to it) and honours --template, voice, music and watermark", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "achados-cli-"));
    const file = path.join(dir, "produto.json");
    fs.writeFileSync(file, JSON.stringify(productJson));
    process.env.COMIC_TTS_VOICE = "pt-BR-FranciscaNeural";
    process.env.COMIC_WATERMARK_TEXT = "wm";
    vi.mocked(pickBackgroundMusic).mockReturnValue("bgm.mp3");
    await runAchadosCommand(["generate:achados", "--product", file, "--template"]);
    const [product, , options] = vi.mocked(runAchadosPipeline).mock.calls[0]!;
    expect(product.media).toEqual([path.join(dir, "a.png")]);
    expect(options).toEqual({ ttsVoice: "pt-BR-FranciscaNeural", useLlm: false, musicPath: "bgm.mp3", watermarkText: "wm" });
    await runAchadosCommand(["generate:achados", "--product", file]);
    expect(vi.mocked(runAchadosPipeline).mock.calls[1]![2].useLlm).toBe(true);
  });
});
