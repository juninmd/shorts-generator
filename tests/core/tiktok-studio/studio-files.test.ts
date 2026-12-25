import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadCookies, loadFailures, loadUploaded, saveFailures, saveUploaded, studioFiles, type StudioFiles } from "../../../src/core/tiktok-studio/studio-files.js";

describe("studio files", () => {
  let files: StudioFiles;
  beforeEach(() => { files = studioFiles(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "studio-")), "account")); });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(path.dirname(files.dir), { recursive: true, force: true });
  });
  const write = (file: string, text: string) => {
    fs.mkdirSync(files.dir, { recursive: true });
    fs.writeFileSync(file, text);
  };

  it("keeps one account per folder, chosen by TIKTOK_STUDIO_DIR", () => {
    vi.stubEnv("TIKTOK_STUDIO_DIR", "");
    expect(studioFiles().cookies).toBe(path.join("tiktok-studio", "cookies.json"));
    vi.stubEnv("TIKTOK_STUDIO_DIR", "/accounts/b");
    expect(studioFiles().uploaded).toBe(path.join("/accounts/b", "uploaded_videos.json"));
  });

  it("starts empty on the first run and reads back what it saved, leaving no temp file", async () => {
    expect((await loadUploaded(files)).size).toBe(0);
    expect(await loadFailures(files)).toEqual({});
    await saveUploaded(files, new Set(["#fé ação.mp4", "b.mp4"]));
    await saveFailures(files, { "c.mp4": { status: "failed", reason: "rede", at: "t" } });
    expect([...await loadUploaded(files)]).toEqual(["#fé ação.mp4", "b.mp4"]);
    expect(await loadFailures(files)).toEqual({ "c.mp4": { status: "failed", reason: "rede", at: "t" } });
    expect(fs.readdirSync(files.dir).sort()).toEqual(["failed_videos.json", "uploaded_videos.json"]);
  });

  it.each(['["a.mp4"', '"a.mp4"', "[1, null]"])("refuses the history %s instead of publishing everything again", async (raw) => {
    write(files.uploaded, raw);
    await expect(loadUploaded(files)).rejects.toThrow("uploaded_videos.json");
  });

  it.each(['{"a.mp4"', "[]", "null"])("refuses the failures file %s instead of freeing videos that may be live", async (raw) => {
    write(files.failed, raw);
    await expect(loadFailures(files)).rejects.toThrow("failed_videos.json");
  });

  it("does not take an unreadable history for a missing one", async () => {
    fs.mkdirSync(files.uploaded, { recursive: true });
    await expect(loadUploaded(files)).rejects.toThrow("EISDIR");
  });

  it("accepts only an array of cookies", async () => {
    expect(await loadCookies(files)).toBeNull();
    write(files.cookies, '{"cookies":[]}');
    expect(await loadCookies(files)).toBeNull();
    write(files.cookies, '[{"name":"sid"}]');
    expect(await loadCookies(files)).toEqual([{ name: "sid" }]);
  });
});
