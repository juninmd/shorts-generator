import { execFile } from "node:child_process";
import { describe, expect, it } from "vitest";

// Exit codes are the contract CronJobs and CI rely on: help is success, a typo is failure.
// Spawn bun by name: process.execPath is node when vitest runs under node (test:coverage).
const runCli = (args: string[]) =>
  new Promise<number>((resolve) => {
    execFile("bun", ["src/cli.ts", ...args], { timeout: 60_000 }, (error) => {
      resolve(error && typeof error.code === "number" ? error.code : 0);
    });
  });

describe("cli exit codes", () => {
  it("treats an explicit --help as success", async () => {
    expect(await runCli(["--help"])).toBe(0);
  }, 70_000);

  it("treats an unknown command as failure", async () => {
    expect(await runCli(["command-que-nao-existe"])).toBe(1);
  }, 70_000);
});
