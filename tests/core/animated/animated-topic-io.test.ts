import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/core/ai-provider.js", () => ({ createModel: vi.fn(() => "model") }));
vi.mock("../../../src/core/generate-json.js", () => ({ generateJsonObject: vi.fn(async () => ({ title: "ok" })) }));

import { generateJsonObject } from "../../../src/core/generate-json.js";
import {
  AnimatedScriptSchema, buildAnimatedMeta, fetchFeedEntries, generateAnimatedScript, parseAtomFeed, scriptToBook,
} from "../../../src/core/animated/animated-topic.js";

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const chapter = (heading: string, narration: string, extra = {}) => ({
  heading, narration, beats: [{ cue: "w1", at: 0.5, pose: "talk" as const }, { pose: "think" as const }], ...extra,
});
const script = { title: "Teste seus prompts", hashtags: ["ia", "#dev"], chapters: [1, 2, 3, 4].map((n) => chapter(`Regra ${n}`, words(30))) };

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("fetchFeedEntries", () => {
  it("returns the newest entries up to the limit", async () => {
    const xml = "<feed>" + [1, 2, 3].map((i) => `<entry><title>T${i}</title></entry>`).join("") + "</feed>";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, text: async () => xml })));
    expect((await fetchFeedEntries("https://feed.test", 2)).map((e) => e.title)).toEqual(["T1", "T2"]);
  });

  it("fails with the HTTP status when the feed is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503 })));
    await expect(fetchFeedEntries()).rejects.toThrow("503");
  });
});

describe("parseAtomFeed edge cases", () => {
  it("drops entries without a title and defaults a missing link and summary to empty", () => {
    const [e, ...rest] = parseAtomFeed("<entry><title>Só título</title></entry><entry><summary>sem título</summary></entry>");
    expect(e).toEqual({ title: "Só título", link: "", summary: "", categories: [] });
    expect(rest).toEqual([]);
  });
});

describe("AnimatedScriptSchema word budget", () => {
  it("rejects a narration over 170 words", () => {
    const long = { ...script, chapters: script.chapters.map((c) => ({ ...c, narration: words(50) })) };
    expect(AnimatedScriptSchema.safeParse(long).success).toBe(false);
  });
});

describe("generateAnimatedScript", () => {
  it("lists the feed suggestions in the prompt", async () => {
    await generateAnimatedScript([{ title: "Radar", link: "l", summary: "resumo", categories: [] }], {} as never, "29/11/2026");
    const prompt = vi.mocked(generateJsonObject).mock.calls[0]![0].prompt as string;
    expect(prompt).toContain("1. Radar: resumo");
    expect(prompt).toContain("29/11/2026");
  });

  it("says there are no suggestions when the feed is empty", async () => {
    await generateAnimatedScript([], {} as never, "d");
    expect(vi.mocked(generateJsonObject).mock.calls[0]![0].prompt).toContain("(sem sugestões hoje)");
  });
});

describe("scriptToBook edge cases", () => {
  it("keeps an explicit `at`, drops emphasis missing from the heading and names an unsluggable heading", () => {
    const s = { ...script, chapters: [chapter("!!!", "nada aqui", { emphasis: "ausente" }), ...script.chapters.slice(1)] };
    const c = scriptToBook(s, "id", "pop").chapters[0]!;
    expect(c.id).toBe("c1-cena");
    expect(c.emphasis).toBeUndefined();
    expect(c.beats[0]).toMatchObject({ at: 0.5, pose: "talk" });
    expect(c.beats[1]).toMatchObject({ at: 0.5 });
  });

  it("puts a first beat with neither cue nor `at` at the chapter start", () => {
    const first = { ...chapter("Início", "fala"), beats: [{ pose: "talk" as const }, { pose: "think" as const }] };
    const book = scriptToBook({ ...script, chapters: [first, ...script.chapters.slice(1)] }, "id", "line");
    expect(book.chapters[0]!.beats[0]).toMatchObject({ at: 0 });
  });
});

describe("buildAnimatedMeta", () => {
  it("uses the managed channel, normalises hashtags and credits the feed source", () => {
    const run = { channelId: "antonio", affiliateLinks: [], focusLabels: ["IA"] };
    const meta = buildAnimatedMeta(script, "v.mp4", 42, { managedRun: run } as never, { title: "Radar", link: "https://r.test", summary: "", categories: [] });
    expect(meta.channelId).toBe("antonio");
    expect(meta.reference).toBe("Radar");
    expect(meta.title).toBe("Teste seus prompts | Antonio Code");
    expect(meta.description).toContain("#ia #dev");
    expect(meta.description).toContain("Inspiração: Radar (https://r.test)");
  });

  it("falls back to the global channel and no credit without a run or source", () => {
    const meta = buildAnimatedMeta(script, "v.mp4", 42, {} as never);
    expect(meta.channelId).toBe("global");
    expect(meta.reference).toBe("Antonio Code");
    expect(meta.description).not.toContain("Inspiração");
  });
});
