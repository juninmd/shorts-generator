import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ scene: vi.fn(), music: vi.fn(), image: vi.fn(), run: vi.fn() }));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../src/core/generated/scene-short.js", () => ({ renderSceneShort: m.scene }));
vi.mock("../../../src/core/generated/music-beds.js", () => ({ musicFor: m.music }));
vi.mock("../../../src/core/generated/safe-media.js", () => ({ downloadImage: m.image }));
vi.mock("../../../src/core/run-binary.js", () => ({ runBinary: m.run }));

import { honestyIssues } from "../../../src/core/achados/achados-honesty.js";
import { sceneScriptIssues } from "../../../src/core/generated/scene-script.js";
import { fetchTopDeals, type Deal } from "../../../src/core/radar/radar-client.js";
import { buildRadarVideo, priceBadge } from "../../../src/core/radar/radar-copy.js";
import { radarFlow, radarFormat } from "../../../src/core/radar/radar-flow.js";
import { buildRadarPrompt, radarFacts, radarIssues, RADAR_WORDS, storeName } from "../../../src/core/radar/radar-prompts.js";
import { dealKey, priceStory, productName, selectDeals } from "../../../src/core/radar/radar-select.js";
import { radarTemplate } from "../../../src/core/radar/radar-template.js";
import { context } from "../generated/fixtures.js";

const now = new Date("2026-12-28T12:00:00Z");
const series = (prices: number[]) => prices.map((price, i) => ({ price, date: new Date(now.getTime() - (prices.length - i) * 12 * 3_600_000).toISOString() }));
const deal = (over: Partial<Deal> = {}): Deal => ({
  external_id: "1", title: "Moedor de café portátil, inox", source: "kabum", category: "casa", image: "https://img/a.jpg", price: 70,
  flags: [], priceBug: false, seriesDates: series(Array(12).fill(100)), ...over,
});
const three = () => ["1", "2", "3"].map((id) => deal({ external_id: id, title: `Moedor de café modelo ${"abc"[Number(id) - 1]}`, price: 70 + Number(id) }));
const none = new Set<string>();

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  m.scene.mockResolvedValue({ outputPath: "/o.mp4", durationSec: 30, silent: false });
  m.image.mockResolvedValue("/photo.jpg");
});

describe("fetchTopDeals", () => {
  it("drops malformed rows without losing the others", async () => {
    const get = vi.fn(async () => Response.json([{ ...deal(), flags: null, seriesDates: null }, { price: -1 }]));
    const deals = await fetchTopDeals(24, 10, { RADAR_BASE_URL: "https://radar.test" }, get as never);
    expect(deals).toHaveLength(1);
    expect(deals[0]).toMatchObject({ flags: [], seriesDates: [] });
    expect(String((get.mock.calls as unknown[][])[0]![0])).toBe("https://radar.test/api/top?hours=24&limit=10");
  });

  it("survives a radar that is down for a moment, but not one that stays down", async () => {
    vi.useFakeTimers();
    const down = () => new Response("", { status: 502 });
    const get = vi.fn().mockResolvedValueOnce(down()).mockResolvedValue(Response.json([deal()]));
    const recovered = fetchTopDeals(24, 10, {}, get);
    const failed = expect(fetchTopDeals(24, 10, {}, vi.fn(async () => down()))).rejects.toThrow("502");
    await vi.runAllTimersAsync();
    expect(await recovered).toHaveLength(1);
    await failed;
    vi.useRealTimers();
  });
});

describe("deal selection", () => {
  it("accepts a real drop and measures it against the usual price, not the average", () => {
    const [pick] = selectDeals([deal({ seriesDates: series([...Array(11).fill(100), 180]) })], none, now);
    expect(pick).toMatchObject({ name: "Moedor de café portátil", story: { usual: 100, dropPct: 30, lowest: 70 } });
    expect(priceStory(deal({ seriesDates: series([...Array(12).fill(100), 90]) }))!.usual).toBe(100);
    expect(priceStory(deal({ seriesDates: series([...Array(6).fill(100), ...Array(5).fill(90), 95]) }))!.usual).toBe(97.5);
  });

  it.each([
    ["Amazon, whose programme forbids scraped prices", { source: "amazon" }],
    ["a wrong price reading", { priceBug: true }],
    ["an inflated old price", { flags: ["preco-maquiado"] }],
    ["health products", { title: "Medidor de glicose digital completo" }],
    ["a title that is not a product", { title: "Características sustentáveis do produto" }],
    ["a title too short to speak", { title: "Moedor inox" }],
    ["no photo", { image: null }],
    ["too few readings", { seriesDates: series([100, 100]) }],
    ["readings from a single day", { seriesDates: Array(12).fill({ price: 100, date: "2026-12-28T01:00:00Z" }) }],
    ["two products sharing a page", { seriesDates: series([...Array(11).fill(100), 5390]) }],
    ["a drop too small to matter", { price: 95 }],
    ["a drop too big to be true", { price: 30 }],
    ["a price last seen days ago", { seriesDates: series(Array(12).fill(100)).map((p) => ({ ...p, date: p.date.replace("2026-12", "2026-11") })) }],
  ])("refuses %s", (_, over) => {
    expect(selectDeals([deal(over as Partial<Deal>)], none, now)).toEqual([]);
  });

  it("does not repeat a product already shown nor list the same name twice", () => {
    const [a, b] = [deal(), deal({ external_id: "2" })];
    expect(selectDeals([a, b], none, now)).toHaveLength(1);
    expect(selectDeals([a], new Set([dealKey(a)]), now)).toEqual([]);
  });

  it("cuts long listing titles at a word and drops the dangling connector", () => {
    expect(productName("Conjunto de garrafas de especiarias rotativas da cozinha com tampa de vidro resistente")).toBe("Conjunto de garrafas de especiarias rotativas da cozinha");
  });
});

describe("format", () => {
  const past = (flow: string, daysAgo: number) => ({ flow, key: `${daysAgo}`, title: "t", createdAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() });

  it("makes one top 3 a week, when the channel has history and there are products", () => {
    const days = [past("achados:day", 1), past("achados:day", 2), past("achados:day", 3)];
    expect(radarFormat([], now, 9)).toBe("day");
    expect(radarFormat(days, now, 9)).toBe("top3");
    expect(radarFormat(days, now, 2)).toBe("day");
    expect(radarFormat([...days, past("achados:top3", 5)], now, 9)).toBe("day");
    expect(radarFormat([...days, past("achados:top3", 8)], now, 9)).toBe("top3");
    expect(radarFormat([], now, 1, "top3")).toBe("top3");
  });
});

describe("script honesty", () => {
  const picks = (n: number) => selectDeals(three(), none, now).slice(0, n) as never;

  it.each([1, 3])("the template for %i product(s) passes the same rules as the AI", (n) => {
    const script = radarTemplate(picks(n));
    const facts = radarFacts(picks(n));
    expect(sceneScriptIssues(script, { ...RADAR_WORDS, minWords: 40, facts, history: [] })).toEqual([]);
    expect(honestyIssues(script.scenes.map((s) => s.narration).join("\n"), facts, true)).toEqual([]);
    expect(radarIssues(picks(n), script)).toEqual([]);
  });

  it("cuts a long product name at a word, never the rest of the title", () => {
    const long = picks(3).map((pick) => ({ ...pick, name: "Conjunto de presilhas outono inverno com cinquenta e quatro peças" })) as never as ReturnType<typeof picks>;
    const top = radarTemplate(long);
    expect(top.title).toBe("3 achados que caíram de preço: Conjunto de presilhas outono inverno");
    expect(radarTemplate([long[0]!]).title).toMatch(/ peças: o preço caiu mesmo\?$| \p{L}+: o preço caiu mesmo\?$/u);
    expect(radarTemplate([long[0]!]).title.length).toBeLessThanOrEqual(70);
    // Three products have to fit in one minute, or a Content ID claim blocks the Short.
    expect(top.scenes.map((s) => s.narration).join(" ").split(" ").length).toBeLessThanOrEqual(110);
  });

  it("requires every product's current price and one scene per product", () => {
    const script = radarTemplate(picks(3));
    script.scenes[1]!.narration = "Um moedor muito bom.";
    expect(radarIssues(picks(3), script)[0]).toContain("produto 1");
    expect(radarIssues(picks(3), { ...script, scenes: script.scenes.filter((_, i) => i !== 1) })).toHaveLength(1);
    expect(radarIssues(picks(3), radarTemplate(picks(1)))[0]).toMatch(/preço|3 cenas/);
    expect(buildRadarPrompt(picks(1), [])).toContain("o produto abaixo");
    expect(storeName("loja-x")).toBe("loja-x");
  });
});

describe("paid links", () => {
  it("are marked on screen, in the description and in YouTube only when a store pays", () => {
    const picks = selectDeals([deal()], none, now) as never as Parameters<typeof radarTemplate>[0];
    expect(priceBadge(picks, false)).toBe("PREÇO DE 27/12/2026 · PODE MUDAR");
    expect(priceBadge(picks, true)).toContain("PUBLICIDADE");
    const free = buildRadarVideo(radarTemplate(picks), picks, false, {});
    expect(free.upload).toEqual({ categoryId: "26" });
    expect(free.description).toContain("https://t.me/o_radar_ofertas");
    const paid = buildRadarVideo(radarTemplate(picks), picks, true, { RADAR_TELEGRAM_URL: "https://t.me/x" });
    expect(paid.upload).toMatchObject({ paidPromotion: true });
    expect(paid.description).toContain("Publicidade:");
  });
});

describe("radarFlow", () => {
  const serve = (deals: Deal[]) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(deals)));

  it("falls back to the honest template and says so on the card", async () => {
    serve([deal()]);
    for (const failure of [new Error("503"), "503"]) {
      const result = await radarFlow.run(context({ now, write: (async () => { throw failure; }) as never }));
      expect(result).toMatchObject({ format: "day", topic: "kabum:1" });
      expect(result.video.warnings![0]).toContain("Roteiro de modelo");
    }
    const { scenes, badge } = m.scene.mock.calls[0]![0];
    expect(badge).toContain("PREÇO DE");
    expect(scenes.map((s: { heading: string }) => s.heading)).toContain("R$ 70,00");
    expect(scenes[2].visuals[0].whole).toBe(true);
  });

  it("top 3 shows photo and chart of each product, and survives a missing photo", async () => {
    serve(three());
    vi.stubEnv("RADAR_PAID_SOURCES", "KaBuM");
    m.image.mockRejectedValueOnce(new Error("404")).mockRejectedValueOnce("404");
    m.scene.mockResolvedValue({ outputPath: "/o.mp4", durationSec: 70, silent: true });
    const write = (async (request: { schema: { parse: (v: unknown) => unknown } }) => ({ engine: "litellm", script: request.schema.parse(radarTemplate(selectDeals(three(), none, now) as never)) })) as never;
    const result = await radarFlow.run(context({ now, format: "top3", write }));
    expect(result.topic.split("+")).toHaveLength(3);
    expect(result.video.upload).toMatchObject({ paidPromotion: true });
    expect(result.video.warnings).toHaveLength(4);
    const { scenes } = m.scene.mock.calls[0]![0];
    expect(scenes[0].visuals).toHaveLength(3);
    expect(scenes[3].visuals).toMatchObject([{ file: "/photo.jpg" }, { whole: true }, { file: "/photo.jpg", crop: { zoom: 1.45 } }]);
  });

  it("Refazer uses the same product, and an empty radar is an error, not an empty video", async () => {
    serve(three());
    const history = { recent: async () => [{ flow: "achados:day", key: "kabum:2", title: "t", createdAt: now.toISOString() }], add: vi.fn() };
    expect((await radarFlow.run(context({ now, history, topic: "kabum:2" }))).topic).toBe("kabum:2");
    expect((await radarFlow.run(context({ now, history }))).topic).not.toBe("kabum:2");
    serve([]);
    await expect(radarFlow.run(context({ now }))).rejects.toThrow("não tem produto novo");
    serve([deal()]);
    await expect(radarFlow.run(context({ now, format: "top3" }))).rejects.toThrow("não tem produto novo");
  });
});
