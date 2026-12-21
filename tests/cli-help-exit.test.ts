import { execFile } from "node:child_process";
import { describe, expect, it } from "vitest";

// Exit codes are the contract CronJobs and CI rely on: help is success, a typo is failure.
// Spawn bun by name: process.execPath is node when vitest runs under node (test:coverage).
// Only a numeric exit code is a verdict; a spawn failure (ENOENT, timeout) must reject, not pass as 0.
const runCli = (args: string[], env: NodeJS.ProcessEnv = process.env) =>
  new Promise<number>((resolve, reject) => {
    execFile("bun", ["src/cli.ts", ...args], { timeout: 60_000, env }, (error) => {
      if (!error) return resolve(0);
      if (typeof error.code === "number") return resolve(error.code);
      reject(error);
    });
  });

describe("cli exit codes", () => {
  it("treats an explicit --help and -h as success", async () => {
    expect(await runCli(["--help"])).toBe(0);
    expect(await runCli(["-h"])).toBe(0);
  }, 70_000);

  it("fails loudly when bun cannot be spawned instead of passing as exit 0", async () => {
    await expect(runCli(["--help"], { ...process.env, PATH: "" })).rejects.toThrow();
  }, 70_000);

  it("treats an unknown command as failure", async () => {
    expect(await runCli(["command-que-nao-existe"])).toBe(1);
  }, 70_000);
});
