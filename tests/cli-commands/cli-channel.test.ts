import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovalStore } from "../../src/core/approval/approval-store.js";
import { testDb, video } from "../core/approval/helpers.js";

const m = vi.hoisted(() => ({ pool: vi.fn(), generate: vi.fn(), deliver: vi.fn(), delivered: vi.fn(), resolve: vi.fn(), text: vi.fn(), config: vi.fn() }));
vi.mock("../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../src/core/config.js", () => ({ loadConfig: m.config }));
vi.mock("../../src/core/control-plane-config.js", () => ({ loadControlPlaneConfig: () => ({}) }));
vi.mock("../../src/core/control-plane-db.js", async (original) => ({ ...(await original<object>()), getControlPlanePool: m.pool }));
vi.mock("../../src/core/secret-store.js", () => ({ createSecretStore: () => ({}) }));
vi.mock("../../src/core/channel-config-resolver.js", () => ({
  ChannelConfigResolver: class { resolveRunConfig = m.resolve; }, buildManagedPipelineConfig: () => ({ managed: true, telegramBotToken: "t", telegramChatId: "42" }),
}));
vi.mock("../../src/core/generated/channel-run.js", () => ({ FLOWS: { dev: { name: "dev" } }, generateForChannel: m.generate, deliverChannelVideo: m.deliver }));
vi.mock("../../src/core/telegram-client.js", () => ({ sendTelegramText: m.text, sendTelegramVideo: vi.fn() }));

const { compare } = vi.hoisted(() => ({ compare: vi.fn() }));
vi.mock("../../src/cli-commands/cli-compare-scripts.js", () => ({ runCompareScripts: compare }));

import { runApprovalRedoCommand, runChannelCli, runChannelCommand } from "../../src/cli-commands/cli-channel.js";

let dir: string;
beforeEach(async () => {
  vi.clearAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cli-"));
  m.config.mockReturnValue({ telegramBotToken: "t", telegramChatId: "42" });
  m.pool.mockReturnValue(await testDb());
  m.generate.mockResolvedValue({ video: video({ videoPath: path.join(dir, "v.mp4") }), delivered: m.delivered });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { process.exitCode = undefined; vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }); });

describe("generate:channel", () => {
  it("--dry-run touches neither the database nor Telegram and leaves the metadata next to the video", async () => {
    await runChannelCommand(["--flow", "dev", "--dry-run"]);
    expect(m.pool).not.toHaveBeenCalled();
    expect(m.deliver).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(dir, "v.mp4.json"))).toBe(true);
  });

  it("uses the channel's own configuration and delivers", async () => {
    m.deliver.mockResolvedValue({ outcome: "waiting", reference: "id" });
    await runChannelCli(["generate:channel", "--flow", "dev", "--managed-channel", "c1", "--format", "repo", "--topic", "a/b"]);
    expect(m.resolve).toHaveBeenCalledWith(expect.any(String), "c1");
    expect(m.generate).toHaveBeenCalledWith({ name: "dev" }, expect.objectContaining({ managed: true }), expect.anything(), expect.objectContaining({ format: "repo", topic: "a/b" }));
    expect(m.deliver).toHaveBeenCalled();
    expect(m.delivered).toHaveBeenCalledTimes(1);
    m.deliver.mockRejectedValueOnce(new Error("banco fora"));
    await expect(runChannelCommand(["--flow", "dev", "--managed-channel", "c1"])).rejects.toThrow("banco fora");
    expect(m.delivered).toHaveBeenCalledTimes(1);
  });

  it("does not fail after the delivery, or the job retry would send the same video twice", async () => {
    m.deliver.mockResolvedValue({ outcome: "published", reference: "url" });
    m.delivered.mockRejectedValue(Object.assign(new Error("recusado"), { status: 400 }));
    await expect(runChannelCommand(["--flow", "dev", "--managed-channel", "c1"])).resolves.toBeUndefined();
    // Silence would leave the owner approving the same episode twice.
    expect(m.text).toHaveBeenCalledWith("t", "42", expect.stringContaining("pode repetir o assunto"));
    m.text.mockRejectedValueOnce(new Error("telegram fora"));
    await expect(runChannelCommand(["--flow", "dev", "--managed-channel", "c1"])).resolves.toBeUndefined();
    m.delivered.mockReset();
  });

  it("routes the comparison", async () => {
    await runChannelCli(["compare:scripts", "3"]);
    expect(compare).toHaveBeenCalledWith(["compare:scripts", "3"]);
  });

  it.each([[[]], [["--flow", "toString", "--dry-run"]], [["--flow", "dev"]]])("refuses incomplete arguments %j", async (args) => {
    await expect(runChannelCommand(args)).rejects.toThrow("Usage");
  });
});

describe("approval:redo", () => {
  async function asked(redo?: string[]) {
    const store = new ApprovalStore(m.pool());
    await store.create("a", video({ redo }));
    await store.move("a", "queued", "redo");
    return store;
  }

  it("remakes each requested video once", async () => {
    const store = await asked(["--flow", "dev"]);
    const run = vi.fn().mockResolvedValue(undefined);
    await runApprovalRedoCommand(run);
    await runApprovalRedoCommand(run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(["--flow", "dev"]);
    expect((await store.get("a"))!.status).toBe("redone");
  });

  it("keeps the current version until the new take exists", async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "redo-")), "v.mp4");
    fs.writeFileSync(file, "x");
    const store = new ApprovalStore(m.pool());
    for (const id of ["fails", "works"]) {
      await store.create(id, video({ videoPath: file, redo: ["--flow", "dev"] }));
      await store.move(id, "queued", "redo");
      await runApprovalRedoCommand(id === "fails" ? vi.fn().mockRejectedValue(new Error("x")) : vi.fn().mockResolvedValue(undefined));
      expect([(await store.get(id))!.status, fs.existsSync(file)]).toEqual(id === "fails" ? ["queued", true] : ["redone", false]);
    }
  });

  it("tells the owner when it cannot, instead of trying forever", async () => {
    for (const failure of [new Error("saiu do <radar>"), "saiu do <radar>"]) {
      m.pool.mockReturnValue(await testDb());
      await asked();
      await runApprovalRedoCommand(vi.fn().mockRejectedValue(failure));
      expect(m.text).toHaveBeenLastCalledWith("t", "42", expect.stringContaining("saiu do &lt;radar&gt;"));
      expect(process.exitCode).toBe(1);
    }
    m.text.mockClear();
    m.config.mockReturnValue({});
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    m.pool.mockReturnValue(await testDb());
    await asked();
    await runApprovalRedoCommand(vi.fn().mockRejectedValue(new Error("x")));
    expect(m.text).not.toHaveBeenCalled();
  });

  it("leaves a request another run already took", async () => {
    await asked(["--flow", "dev"]);
    const db = m.pool();
    const query = db.query.bind(db);
    m.pool.mockReturnValue({ ...db, query: async (sql: string, values: unknown[]) => (sql.startsWith("UPDATE video_approvals") ? { rows: [], rowCount: 0 } : query(sql, values)) });
    const run = vi.fn();
    await runApprovalRedoCommand(run);
    expect(run).not.toHaveBeenCalled();
    await expect(runChannelCli(["approval:redo"])).resolves.toBeUndefined();
  });
});
