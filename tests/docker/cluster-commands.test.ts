import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** `bun run <name>` of every workload in juninmd/app-charts (shorts-generator/): a missing one fails each run. */
const CLUSTER_SCRIPTS = ["start", "cli", "generate", "generate:quiz", "generate:bible", "queue:process"];

describe("scripts the cluster runs", () => {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };

  it.each(CLUSTER_SCRIPTS)("package.json has %s", (name) => {
    expect(scripts[name]).toMatch(/^bun src\/(cli|server\/index)\.ts/);
  });
});
