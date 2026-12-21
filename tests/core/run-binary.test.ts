import { describe, expect, it } from "vitest";
import { runBinary } from "../../src/core/run-binary.js";
import { runWithSignal } from "../../src/core/run-context.js";

describe("runBinary", () => {
  it("returns stdout as text for a finished process", async () => {
    const { stdout } = await runBinary(process.execPath, ["-e", "process.stdout.write('ok')"]);
    expect(stdout).toBe("ok");
  });

  it("stops a running child when the current job is cancelled", async () => {
    const controller = new AbortController();
    const child = runWithSignal(controller.signal, () =>
      runBinary(process.execPath, ["-e", "setTimeout(() => {}, 60000)"]),
    );
    setTimeout(() => controller.abort(), 50);
    await expect(child).rejects.toThrow();
  });
});
