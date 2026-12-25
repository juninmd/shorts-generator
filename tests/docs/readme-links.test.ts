import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("docs links", () => {
  it.each(["README.md", "AGENTS.md", "CLAUDE.md"])("%s only points to files that exist", (file) => {
    const targets = [...fs.readFileSync(file, "utf8").matchAll(/\]\(([^)#\s]+)/g)]
      .map((match) => match[1]!)
      .filter((target) => !/^[a-z]+:/i.test(target));
    expect(targets.filter((target) => !fs.existsSync(path.resolve(target)))).toEqual([]);
  });
});
