import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInteractive } from "../src/cli-interactive.js";
import { runGenerateCommand } from "../src/cli-commands/cli-generate.js";
import { runQuizCommand } from "../src/cli-commands/cli-quiz.js";
import { runMetricsDigestCommand } from "../src/cli-commands/cli-metrics-digest.js";
import { startServer } from "../src/server/index.js";
import { logger } from "../src/core/logger.js";
import * as queueClient from "../src/core/queue-client.js";
import * as queue from "../src/core/queue.js";
import * as comic from "../src/cli-commands/cli-comic.js";
import * as socialQueue from "../src/core/social-queue.js";
import * as faceless from "../src/cli-commands/cli-faceless.js";
import * as trending from "../src/cli-commands/cli-trending.js";
import * as bible from "../src/cli-commands/cli-bible.js";

vi.mock("../src/cli-interactive.js");
vi.mock("../src/cli-commands/cli-generate.js");
vi.mock("../src/cli-commands/cli-quiz.js");
vi.mock("../src/cli-commands/cli-metrics-digest.js");
vi.mock("../src/server/index.js");
vi.mock("../src/core/logger.js", () => ({ logger: { fatal: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../src/core/queue-client.js", () => ({ closeQueueConnections: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/core/queue.js", () => ({ processQueueUntilEmpty: vi.fn().mockResolvedValue(undefined), retryFailedWithExistingFiles: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/cli-commands/cli-comic.js", () => ({ runComicCommand: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/cli-commands/cli-channel.js", () => ({ runChannelCli: vi.fn() }));
vi.mock("../src/cli-commands/cli-animated.js", () => ({ runAnimatedCommand: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/core/social-queue.js", () => ({ processSocialQueue: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/core/config.js", () => ({ loadConfig: vi.fn(() => ({ outputDir: "out" })) }));
vi.mock("../src/cli-commands/cli-faceless.js", () => ({ runFacelessCommand: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/cli-commands/cli-bible.js", () => ({ runBibleCommand: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/cli-commands/cli-trending.js", () => ({ runTrendingCommand: vi.fn().mockResolvedValue(undefined) }));

const originalArgv = process.argv;
const originalEnv = process.env;

describe("cli", () => {
  let consoleSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.exitCode = 0;
    process.argv = ["node", "cli.ts"];
    process.env = { ...originalEnv };
    consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = originalArgv;
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  const runCli = async (args: string[]) => {
    process.argv = ["node", "cli.ts", ...args];
    vi.resetModules();
    await import("../src/cli.js");
    await new Promise(process.nextTick);
  };


  it("should run generate command", async () => {
    await runCli(["generate"]);
    expect(runGenerateCommand).toHaveBeenCalledWith("generate", ["generate"]);
  });

  it("should run generate:top command", async () => {
    await runCli(["generate:top"]);
    expect(runGenerateCommand).toHaveBeenCalledWith("generate:top", ["generate:top"]);
  });

  it("should run generate:quiz command", async () => {
    await runCli(["generate:quiz"]);
    expect(runQuizCommand).toHaveBeenCalledWith(["generate:quiz"]);
  });

  it("should run generate:metrics-digest command", async () => {
    await runCli(["generate:metrics-digest"]);
    expect(runMetricsDigestCommand).toHaveBeenCalled();
  });

  it("should run generate:faceless command", async () => {
    await runCli(["generate:faceless", "--topic", "x"]);
    expect(faceless.runFacelessCommand).toHaveBeenCalledWith(["generate:faceless", "--topic", "x"]);
  });

  it("should run generate:bible command", async () => {
    await runCli(["generate:bible", "--passage", "x"]);
    expect(bible.runBibleCommand).toHaveBeenCalledWith(["generate:bible", "--passage", "x"]);
  });

  it.each(["generate:channel", "approval:redo", "compare:scripts"])("should route %s to the channel commands", async (command) => {
    const channel = await import("../src/cli-commands/cli-channel.js");
    await runCli([command, "--flow", "dev"]);
    expect(channel.runChannelCli).toHaveBeenCalledWith([command, "--flow", "dev"]);
  });

  it("should run generate:trending command", async () => {
    await runCli(["generate:trending"]);
    expect(trending.runTrendingCommand).toHaveBeenCalled();
  });

  it("should run generate:animated command", async () => {
    const animated = await import("../src/cli-commands/cli-animated.js");
    await runCli(["generate:animated", "--demo"]);
    expect(animated.runAnimatedCommand).toHaveBeenCalledWith(["generate:animated", "--demo"]);
  });

  it("should run generate:comic command", async () => {
    await runCli(["generate:comic"]);
    expect(comic.runComicCommand).toHaveBeenCalledWith("comic", ["generate:comic"]);
  });

  it("should run queue:process command", async () => {
    await runCli(["queue:process"]);
    expect(queue.processQueueUntilEmpty).toHaveBeenCalled();
    expect(socialQueue.processSocialQueue).toHaveBeenCalledWith({ outputDir: "out" });
  });

  it("should run queue:retry command", async () => {
    await runCli(["queue:retry"]);
    expect(queue.retryFailedWithExistingFiles).toHaveBeenCalled();
  });

  it("should run server command with port", async () => {
    process.env.PORT = "4000";
    await runCli(["server"]);
    expect(startServer).toHaveBeenCalledWith("4000");
  });

  it("should run server command with default port", async () => {
    delete process.env.PORT;
    await runCli(["server"]);
    expect(startServer).toHaveBeenCalledWith("3000");
  });

  it("should run interactive command", async () => {
    await runCli(["interactive"]);
    expect(runInteractive).toHaveBeenCalled();
  });

  it("should print usage on default", async () => {
    await runCli([]);
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
  });

  it("should handle error", async () => {
    vi.mocked(runGenerateCommand).mockRejectedValueOnce(new Error("fail"));
    await runCli(["generate"]);
    expect(logger.fatal).toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  // #330: comando desconhecido é erro (exit 1); sem comando, ajuda sai 0.
  it("unknown command prints usage and exits 1", async () => {
    await runCli(["generate:typo"]);
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
    expect(process.exitCode).toBe(1);
  });

  it("no command prints usage and exits 0", async () => {
    await runCli([]);
    expect(process.exitCode).toBe(0);
  });

  // #330: PORT inválida falha claro e nunca sobe o servidor.
  it.each(["abc", "0", "70000", "3.5"])("invalid PORT %s is rejected", async (port) => {
    process.env.PORT = port;
    await runCli(["server"]);
    expect(startServer).not.toHaveBeenCalled();
    expect(logger.fatal).toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  // #330: só o primeiro '--' separador sai; o segundo é valor legítimo.
  it("strips only the first -- separator", async () => {
    await runCli(["--", "generate"]);
    expect(runGenerateCommand).toHaveBeenCalledWith("generate", ["generate"]);
    vi.clearAllMocks();
    // Separador (1º '--') sai; o '--' seguinte é valor legítimo de --query.
    await runCli(["generate", "--", "--query", "--"]);
    expect(runGenerateCommand).toHaveBeenCalledWith("generate", ["generate", "--query", "--"]);
  });

  // #330: falha ao fechar a fila é só warn — não vira unhandled rejection nem
  // mascara o exit code de um comando que terminou bem.
  it("closeQueueConnections rejection warns and keeps exit code 0", async () => {
    vi.mocked(queueClient.closeQueueConnections).mockRejectedValueOnce(new Error("close failed"));
    await runCli(["generate"]);
    await new Promise(process.nextTick);
    await new Promise(process.nextTick);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.any(Error) }),
      "Failed to close queue connections",
    );
    expect(process.exitCode).toBe(0);
  });

  // #330: .env nunca sobrescreve o ambiente real (guarda de regressão no fonte:
  // dotenvConfig({ override: true }) ignorava segredos do CronJob/K8s).
  it("dotenv does not override the real environment", () => {
    const source = readFileSync(join(process.cwd(), "src", "cli.ts"), "utf8");
    expect(source).not.toContain("override: true");
  });
});
