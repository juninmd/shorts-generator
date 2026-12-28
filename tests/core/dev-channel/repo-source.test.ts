import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ trending: vi.fn(), readme: vi.fn(), warn: vi.fn() }));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: m.warn } }));
vi.mock("../../../src/core/trending/github-trending.js", async (original) => ({ ...(await original<object>()), fetchTrendingRepos: m.trending }));
vi.mock("../../../src/core/trending/readme.js", async (original) => ({ ...(await original<object>()), fetchReadme: m.readme }));

import { findRepo, isSafeRepo } from "../../../src/core/dev-channel/repo-source.js";

const repo = (fullName: string, over = {}) => ({ fullName, htmlUrl: "", description: "A tool", stars: 500, language: "Go", defaultBranch: "main", ...over });
const PROSE = `# Title\n\n${"This is a readable sentence about the project. ".repeat(12)}\n\n![shot](https://raw.githubusercontent.com/a/b/a.png)\n`;
const now = new Date("2026-12-28T00:00:00Z");

beforeEach(() => { vi.resetAllMocks(); m.readme.mockResolvedValue(PROSE); });

describe("findRepo", () => {
  it("skips used, unsafe, non-code, unreadable and picture-less repositories, best ranked first", async () => {
    m.trending.mockResolvedValue([
      repo("a/used", { stars: 900 }), repo("a/game-cheat", { stars: 890 }), repo("a/license", { stars: 880, language: null }),
      repo("a/broken", { stars: 870 }), repo("a/broken2", { stars: 865 }), repo("a/short", { stars: 860 }), repo("a/plain", { stars: 850 }), repo("a/elsewhere", { stars: 840 }), repo("a/good", { stars: 700, description: null }),
    ]);
    m.readme.mockImplementation(async (name: string) => {
      if (name === "a/broken") throw new Error("404");
      if (name === "a/broken2") throw "404";
      if (name === "a/elsewhere") return PROSE.replace("raw.githubusercontent.com", "i.imgur.com");
      return name === "a/short" ? "# x\n\nshort" : name === "a/plain" ? PROSE.replace(/!\[.*\n/, "") : PROSE;
    });
    const found = await findRepo("repo", new Set(["a/used"]), { now });
    expect(found.repo.fullName).toBe("a/good");
    expect(found.facts).toContain("Estrelas no GitHub: 700");
    expect(found.facts).toContain("(sem descrição)");
    expect(m.warn).toHaveBeenCalledTimes(2);
  });

  it("Refazer gets the same repository back even though it is already used", async () => {
    m.trending.mockResolvedValue([repo("a/other"), repo("A/Same", { language: null })]);
    m.readme.mockResolvedValue(PROSE.replace(/!\[.*\n/, ""));
    expect((await findRepo("repo", new Set(["a/same"]), { now, only: "a/SAME" })).repo.fullName).toBe("A/Same");
  });

  it("searches each AI topic and says so when nothing is left", async () => {
    m.trending.mockResolvedValue([]);
    await expect(findRepo("tool", new Set(), { now, token: "t" })).rejects.toThrow("Nenhum repositório novo");
    expect(m.trending.mock.calls.map(([q]) => q.topic)).toEqual(["ai-agents", "mcp", "llm"]);
  });

  it("treats cracks and cheats as unsafe in any spelling of the name", () => {
    expect(isSafeRepo(repo("x/windows-activator"))).toBe(false);
    expect(isSafeRepo(repo("x/y", { description: "Free Keygen" }))).toBe(false);
    expect(isSafeRepo(repo("x/crackerjack-ui", { description: null }))).toBe(true);
  });
});
