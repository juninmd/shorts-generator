import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runTikTokStudioCommand, TIKTOK_STUDIO_USAGE } from "../../src/cli-commands/cli-tiktok-studio.js";
import { uploadFolder } from "../../src/core/tiktok-studio/studio-upload.js";

vi.mock("../../src/core/tiktok-studio/studio-upload.js", () => ({ uploadFolder: vi.fn() }));
vi.mock("../../src/server/index.js", () => ({ startServer: vi.fn() }));
vi.mock("../../src/core/queue-client.js", () => ({ closeQueueConnections: vi.fn().mockResolvedValue(undefined) }));

const run = (...args: string[]) => runTikTokStudioCommand(["publish:tiktok-studio", ...args]);

describe("cli publish:tiktok-studio", () => {
  const { argv, exitCode } = process;
  let error: any;
  beforeEach(() => {
    vi.stubEnv("TIKTOK_VIDEO_FOLDER", "");
    vi.mocked(uploadFolder).mockReset().mockResolvedValue(true);
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    process.argv = argv;
    process.exitCode = exitCode;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("uploads the folder given, or the one from the environment", async () => {
    await run("/videos");
    expect(uploadFolder).toHaveBeenLastCalledWith("/videos", { dryRun: false });
    vi.stubEnv("TIKTOK_VIDEO_FOLDER", "/env");
    await run("--dry-run");
    expect(uploadFolder).toHaveBeenLastCalledWith("/env", { dryRun: true });
    expect(process.exitCode).toBe(exitCode);
  });

  it.each([[["/videos", "--dryrun"]], [[]], [["/a", "/b"]]])("publishes nothing with the arguments %j", async (args) => {
    await run(...args);
    expect(uploadFolder).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(TIKTOK_STUDIO_USAGE);
    expect(process.exitCode).toBe(1);
  });

  it("exits with 1 when a video needs attention", async () => {
    vi.mocked(uploadFolder).mockResolvedValue(false);
    await run("/videos");
    expect(process.exitCode).toBe(1);
  });

  it("is reachable from the CLI and listed in the usage", async () => {
    process.argv = ["node", "cli.ts", "publish:tiktok-studio", "/videos", "--dry-run"];
    await import("../../src/cli.js");
    await vi.waitFor(() => expect(uploadFolder).toHaveBeenCalledWith("/videos", { dryRun: true }));
    const { USAGE } = await import("../../src/cli-usage.js");
    expect(USAGE).toContain("publish:tiktok-studio <pasta> [--dry-run]");
  });
});
