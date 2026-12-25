import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { captionFromJson } from "../../../src/core/tiktok-studio/studio-caption.js";
import { studioFiles, type StudioFiles } from "../../../src/core/tiktok-studio/studio-files.js";
import { describePlan, describeSkipped, planUpload, selectPendingVideos } from "../../../src/core/tiktok-studio/studio-plan.js";

describe("selectPendingVideos", () => {
  it("takes .mp4 in any case, skips the sent ones and keeps a stable order", () => {
    expect(selectPendingVideos(["z.mp4", "b.MP4", "a.mp4", "c.txt", "mp4"], new Set(["a.mp4"]))).toEqual(["b.MP4", "z.mp4"]);
  });
});

describe("captionFromJson", () => {
  it("joins the caption and the hashtags, with or without #", () => {
    expect(captionFromJson('{"caption":" Pão caseiro ","hashtags":["receita","#pão"]}')).toBe("Pão caseiro #receita #pão");
    expect(captionFromJson('{"hashtags":["receita"]}')).toBe("#receita");
    expect(captionFromJson('{"caption":"linha 1\\nlinha 2"}')).toBe("linha 1\nlinha 2");
  });

  it.each([
    ['{"caption":', "JSON inválido"],
    ['["texto"]', "esperado um objeto"],
    ["{}", "legenda vazia"],
    ['{"caption":5}', '"caption" precisa ser texto'],
    ['{"caption":"a","hashtags":"receita"}', '"hashtags" precisa ser uma lista'],
    ['{"hashtags":["duas palavras"]}', '"hashtags" precisa ser uma lista'],
    ['{"caption":"a","scheduleAt":"2026-12-31T10:00"}', "campo não suportado: scheduleAt"],
  ])("refuses %s", (raw, reason) => {
    expect(() => captionFromJson(raw)).toThrow(reason);
  });
});

describe("planUpload", () => {
  let dir: string;
  let files: StudioFiles;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-plan-"));
    files = studioFiles(path.join(dir, "account"));
    fs.mkdirSync(files.dir);
    for (const name of ["1.mp4", "2.MP4", "3.mp4", "4.mp4", "5.mp4"]) fs.writeFileSync(path.join(dir, name), "x");
    fs.writeFileSync(path.join(dir, "2.json"), '\uFEFF{"caption":"Dois\\nlinhas","hashtags":["b"]}');
    fs.writeFileSync(path.join(dir, "3.json"), '{"caption":"Três","scheduleAt":"amanhã"}');
    fs.writeFileSync(files.uploaded, '["1.mp4"]');
    fs.writeFileSync(files.failed, '{"4.mp4":{"status":"unconfirmed","reason":"r","at":"t"},"5.mp4":{"status":"failed","reason":"r","at":"t"}}');
  });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it("separates what goes, what waits for a check and what has a bad caption", async () => {
    const plan = await planUpload(dir, files);
    expect(plan.ready).toEqual([{ video: "2.MP4", caption: "Dois\nlinhas #b" }, { video: "5.mp4", caption: undefined }]);
    expect(plan.waiting).toEqual(["4.mp4"]);
    expect(plan.invalid).toEqual([{ video: "3.mp4", reason: "3.json: campo não suportado: scheduleAt" }]);
    expect(describeSkipped(plan, files)).toEqual([
      expect.stringContaining("(não serão reenviados): 4.mp4"),
      expect.stringContaining(files.failed),
      "Legenda com problema, 3.mp4 não será enviado: 3.json: campo não suportado: scheduleAt",
    ]);
  });

  it("describes the plan without writing anything", async () => {
    const before = fs.readdirSync(files.dir);
    const plan = await planUpload(dir, files);
    const text = describePlan(plan);
    expect(text).toContain("1. 2.MP4\n   legenda: Dois\n            linhas #b");
    expect(text).toContain("2. 5.mp4\n   legenda: (sem arquivo");
    expect(text).toContain("Seriam enviados: 2. Já enviados antes: 1. Nada foi publicado.");
    expect(describeSkipped({ ...plan, waiting: [], invalid: [] }, files)).toEqual([]);
    expect(fs.readdirSync(files.dir)).toEqual(before);
  });
});
