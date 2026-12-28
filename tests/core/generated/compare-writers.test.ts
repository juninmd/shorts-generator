import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ feed: vi.fn(), render: vi.fn(), litellm: vi.fn(), opencode: vi.fn(), dir: "" }));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("../../../src/core/animated/animated-topic.js", async (original) => ({ ...(await original<object>()), fetchFeedEntries: m.feed }));
vi.mock("../../../src/core/animated/animated-pipeline.js", () => ({ runAnimatedPipeline: m.render }));
vi.mock("../../../src/core/config.js", () => ({ loadConfig: () => ({ outputDir: m.dir }) }));
vi.mock("../../../src/core/generated/script-writer.js", () => ({ litellmWriter: () => m.litellm, opencodeWriter: () => m.opencode }));

import { runCompareScripts } from "../../../src/cli-commands/cli-compare-scripts.js";
import { comparisonSheets, compareWriters } from "../../../src/core/generated/compare-writers.js";

beforeEach(() => {
  vi.resetAllMocks();
  m.dir = fs.mkdtempSync(path.join(os.tmpdir(), "cmp-"));
  m.feed.mockResolvedValue([]);
  let n = 0;
  m.litellm.mockImplementation(async () => ({ script: { title: `Do litellm ${++n}` } }));
  m.opencode.mockRejectedValueOnce(new Error("timeout")).mockRejectedValueOnce("caiu").mockResolvedValue({ script: { title: "Do agente" } });
});
afterEach(() => fs.rmSync(m.dir, { recursive: true, force: true }));

describe("compareWriters", () => {
  const base = { config: {} as never, now: new Date(0) };

  it("asks both the same thing, never renders, and hides who wrote each script", async () => {
    const draws = [0.1, 0.9, 0.1];
    const compared = await compareWriters(base, { litellm: m.litellm, opencode: m.opencode }, 3, () => draws.shift()!);
    expect(m.render).not.toHaveBeenCalled();
    expect(m.litellm.mock.calls.map(([r]) => r.prompt)).toEqual(m.opencode.mock.calls.map(([r]) => r.prompt));
    expect(m.litellm.mock.calls[2]![0].prompt).toContain("Do litellm 2");
    const { sheet, key } = comparisonSheets(compared);
    expect(sheet).toContain("FALHOU: timeout");
    expect(sheet).toContain("FALHOU: caiu");
    expect(sheet).not.toContain("opencode");
    expect(key).toBe("1. A = litellm, B = opencode\n2. A = opencode, B = litellm\n3. A = litellm, B = opencode\n");
  });

  it("does not hide a failure that came before the writers", async () => {
    await expect(compareWriters({ ...base, now: undefined as never }, { litellm: m.litellm, opencode: m.opencode }, 1)).rejects.toThrow(TypeError);
  });
});

describe("compare:scripts", () => {
  it("writes the sheet and the key in separate files", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await runCompareScripts(["compare:scripts", "2"]);
    expect(fs.readdirSync(path.join(m.dir, "compare-scripts")).sort()).toEqual(["gabarito.md", "roteiros.md"]);
    await runCompareScripts(["compare:scripts"]);
    expect(m.litellm).toHaveBeenCalledTimes(12);
    await expect(runCompareScripts(["compare:scripts", "0"])).rejects.toThrow("Usage");
  });
});
