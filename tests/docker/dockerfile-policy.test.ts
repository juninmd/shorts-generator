import { globSync, readFileSync } from "node:fs";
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

describe("Python packages in the image", () => {
  const PACKAGES: Record<string, string> = { PIL: "pillow", edge_tts: "edge-tts", numpy: "numpy" };

  it("installs what the render scripts import, which a developer machine may have by accident", () => {
    const lock = readFileSync("tests/yt-download/uv.lock", "utf8");
    const sources = globSync("scripts/{*,stickman/*}.py").map((file) => readFileSync(file, "utf8")).join("\n");
    const used = Object.keys(PACKAGES).filter((name) => new RegExp(`^(import|from) ${name}\\b`, "m").test(sources));
    expect(used).toContain("PIL");
    for (const name of used) expect(lock).toContain(`name = "${PACKAGES[name]}"`);
  });

  it("imports them during the build, so an image that cannot render is never published", () => {
    const check = instructions("RUN").find((line) => line.includes("import comic_tts"));
    for (const script of ["price_chart", "stickman.render", "track_speaker"]) expect(check).toContain(script);
  });
});
