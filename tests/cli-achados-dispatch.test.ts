import { describe, it, expect, vi, afterEach } from "vitest";
import * as achados from "../src/cli-commands/cli-achados.js";

vi.mock("../src/cli-commands/cli-achados.js", () => ({ runAchadosCommand: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/server/index.js", () => ({ startServer: vi.fn() }));
vi.mock("../src/core/queue-client.js", () => ({ closeQueueConnections: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/core/logger.js", () => ({ logger: { fatal: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const originalArgv = process.argv;

describe("cli generate:achados", () => {
  afterEach(() => {
    process.argv = originalArgv;
  });

  it("dispatches to the achados command and lists it in the usage", async () => {
    process.argv = ["node", "cli.ts", "generate:achados", "--demo"];
    vi.resetModules();
    await import("../src/cli.js");
    await new Promise(process.nextTick);
    expect(achados.runAchadosCommand).toHaveBeenCalledWith(["generate:achados", "--demo"]);
    const { USAGE } = await import("../src/cli-usage.js");
    expect(USAGE).toContain("generate:achados --demo | --product <produto.json>");
  });
});
