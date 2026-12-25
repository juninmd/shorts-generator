import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withStudioPage } from "../../../src/core/tiktok-studio/studio-browser.js";
import { publishVideo, SessionExpiredError } from "../../../src/core/tiktok-studio/studio-publisher.js";
import { uploadFolder } from "../../../src/core/tiktok-studio/studio-upload.js";

vi.mock("../../../src/core/tiktok-studio/studio-browser.js", () => ({ withStudioPage: vi.fn((_cookies, use) => use("page")) }));
vi.mock("../../../src/core/tiktok-studio/studio-publisher.js", async (original) => ({ ...await original<object>(), publishVideo: vi.fn() }));

describe("uploadFolder", () => {
  let dir: string;
  let account: string;
  let log: any;
  let error: any;
  const put = (name: string, text = "x") => fs.writeFileSync(path.join(dir, name), text);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-upload-"));
    account = path.join(dir, "account");
    fs.mkdirSync(account);
    vi.stubEnv("TIKTOK_STUDIO_DIR", account);
    vi.mocked(withStudioPage).mockClear();
    vi.mocked(publishVideo).mockReset().mockResolvedValue(undefined);
    log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void) => { run(); return 0; }) as any);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("--dry-run opens no browser, needs no cookies and writes nothing", async () => {
    put("a.mp4");
    expect(await uploadFolder(dir, { dryRun: true })).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Seriam enviados: 1."));
    expect(withStudioPage).not.toHaveBeenCalled();
    expect(fs.readdirSync(account)).toEqual([]);
  });

  it("does not open the browser when nothing is pending", async () => {
    expect(await uploadFolder(dir)).toBe(true);
    expect(log).toHaveBeenCalledWith("Todos os vídeos já foram enviados! Nada a fazer.");
    put("a.mp4");
    put("a.json", "{}");
    expect(await uploadFolder(dir)).toBe(false);
    expect(log).toHaveBeenCalledWith("Nenhum outro vídeo para enviar.");
    expect(withStudioPage).not.toHaveBeenCalled();
  });

  it("asks for the session before opening the browser", async () => {
    put("a.mp4");
    expect(await uploadFolder(dir)).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("cookies.json"));
    expect(withStudioPage).not.toHaveBeenCalled();
  });

  it("publishes the folder with each caption and a second run sends nothing", async () => {
    fs.writeFileSync(path.join(account, "cookies.json"), "[]");
    put("a.mp4");
    put("a.json", '{"caption":"Oi"}');
    expect(await uploadFolder(dir, { uploadUrl: "http://local/upload" })).toBe(true);
    expect(publishVideo).toHaveBeenCalledWith("page", path.join(dir, "a.mp4"), expect.objectContaining({ uploadUrl: "http://local/upload", caption: "Oi" }));
    expect(await uploadFolder(dir)).toBe(true);
    expect(publishVideo).toHaveBeenCalledTimes(1);
  });

  it("reports a failed video and an interrupted batch as not ok", async () => {
    fs.writeFileSync(path.join(account, "cookies.json"), "[]");
    put("a.mp4");
    vi.mocked(publishVideo).mockRejectedValueOnce(new Error("travou"));
    expect(await uploadFolder(dir)).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("failed_videos.json"));
    vi.mocked(publishVideo).mockRejectedValueOnce(new SessionExpiredError("sessão expirada"));
    expect(await uploadFolder(dir)).toBe(false);
    expect(error).toHaveBeenCalledWith("Lote interrompido: sessão expirada");
  });
});
