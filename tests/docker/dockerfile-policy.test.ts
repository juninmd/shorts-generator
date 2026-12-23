import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dockerfile = readFileSync("Dockerfile", "utf8");
const dockerignore = readFileSync(".dockerignore", "utf8").split("\n").map((line) => line.trim());
const instructions = (name: string) =>
  dockerfile.split("\n").filter((line) => line.trim().toUpperCase().startsWith(`${name} `));

describe("Dockerfile supply chain and runtime user (#289)", () => {
  it("pins every base and copied-from image by digest", () => {
    const images = [
      ...instructions("FROM").map((line) => line.split(/\s+/)[1]),
      ...dockerfile.match(/--from=\S+/g)!.map((flag) => flag.slice("--from=".length)),
    ];
    expect(images.length).toBeGreaterThanOrEqual(2);
    for (const image of images) expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
  });

  it("never downloads remote scripts or unpinned pre-releases", () => {
    expect(instructions("ADD").filter((line) => /https?:\/\//.test(line))).toEqual([]);
    expect(dockerfile).not.toMatch(/--pre\b/);
    expect(dockerfile).toContain("uv sync --frozen");
  });

  it("drops root before the command runs", () => {
    const users = instructions("USER");
    expect(users.length).toBeGreaterThan(0);
    expect(users.at(-1)).toMatch(/^USER\s+10001(:10001)?$/);
    expect(dockerfile.lastIndexOf("USER ")).toBeGreaterThan(dockerfile.lastIndexOf("RUN "));
  });

  it("keeps secrets and host leftovers out of the build context", () => {
    for (const pattern of [".env", ".env.*", "**/.env.*", ".git", "*.whl", "**/node_modules", "**/coverage"]) {
      expect(dockerignore).toContain(pattern);
    }
  });
});
