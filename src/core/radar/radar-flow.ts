import path from "node:path";
import { honestyIssues } from "../achados/achados-honesty.js";
import type { HistoryItem } from "../generated/content-history.js";
import { lengthWarning, SILENT_WARNING, type Flow, type FlowContext, type FlowResult } from "../generated/flow-types.js";
import { musicFor } from "../generated/music-beds.js";
import { slugify } from "../generated/pick.js";
import { renderSceneShort } from "../generated/scene-short.js";
import { sceneScriptSchema, type SceneScript } from "../generated/scene-script.js";
import { logger } from "../logger.js";
import { fetchTopDeals } from "./radar-client.js";
import { buildRadarVideo, isPaid, priceBadge } from "./radar-copy.js";
import { buildRadarPrompt, RADAR_WORDS, radarFacts, radarIssues } from "./radar-prompts.js";
import { dealKey, selectDeals, type DealPick } from "./radar-select.js";
import { radarTemplate } from "./radar-template.js";
import { preparePickMedia, radarScenes } from "./radar-visuals.js";

export type RadarFormat = "day" | "top3";
const WEEK_MS = 7 * 24 * 3_600_000;
const WINDOW_HOURS = 168;
const SEPARATOR = "+";

/** One "top 3" a week, a single find on the other days. */
export function radarFormat(history: readonly HistoryItem[], now: Date, available: number, forced?: string): RadarFormat {
  if (forced === "day" || forced === "top3") return forced;
  const last = history.find((item) => item.flow === "achados:top3");
  const due = !last || now.getTime() - Date.parse(last.createdAt) >= WEEK_MS;
  return due && history.length >= 3 && available >= 3 ? "top3" : "day";
}

async function choosePicks(ctx: FlowContext, history: HistoryItem[]): Promise<{ format: RadarFormat; picks: [DealPick, ...DealPick[]] }> {
  const wanted = ctx.topic?.split(SEPARATOR);
  const used = new Set(wanted ? [] : history.flatMap((item) => item.key.split(SEPARATOR)));
  const fresh = selectDeals(await fetchTopDeals(WINDOW_HOURS), used, ctx.now);
  const pool = wanted ? fresh.filter((pick) => wanted.includes(dealKey(pick.deal))) : fresh;
  const format = radarFormat(history, ctx.now, pool.length, ctx.format);
  const [first, ...rest] = pool.slice(0, format === "top3" ? 3 : 1);
  if (!first || (format === "top3" && rest.length < 2)) throw new Error("O radar não tem produto novo que passe nos critérios hoje");
  return { format, picks: [first, ...rest] };
}

async function writeScript(ctx: FlowContext, picks: [DealPick, ...DealPick[]], history: HistoryItem[]): Promise<{ script: SceneScript; warnings: string[] }> {
  const facts = radarFacts(picks);
  const rules = {
    ...RADAR_WORDS, facts, history,
    extra: (text: string, script: SceneScript) => [...honestyIssues(text, facts, true), ...radarIssues(picks, script)],
  };
  try {
    const { script, engine } = await ctx.write<SceneScript>({ schema: sceneScriptSchema(rules), prompt: buildRadarPrompt(picks, history) });
    logger.info({ title: script.title, engine }, "Radar script ready");
    return { script, warnings: [] };
  } catch (error) {
    logger.warn({ error: error instanceof Error ? error.message : String(error) }, "Radar script failed; using the template");
    return { script: radarTemplate(picks), warnings: ["Roteiro de modelo: a IA não respondeu ou não passou nas regras"] };
  }
}

export const radarFlow: Flow = {
  name: "achados",
  idleAfterHours: 26,
  async run(ctx: FlowContext): Promise<FlowResult> {
    const history = await ctx.history.recent();
    const { format, picks } = await choosePicks(ctx, history);
    const { script, warnings } = await writeScript(ctx, picks, history);
    const id = `achado-${slugify(picks[0].name)}-${ctx.now.toISOString().slice(0, 10)}`;
    const { media, warnings: mediaWarnings } = await preparePickMedia(picks, path.join(ctx.config.tempDir, "radar", id));
    const paid = isPaid(picks);
    const result = await renderSceneShort({
      id, title: script.title, badge: priceBadge(picks, paid), brand: "achadinhos", firstVoice: "edge", scenes: radarScenes(script, picks, media),
    }, {
      outputDir: ctx.config.outputDir,
      width: ctx.config.verticalWidth,
      height: ctx.config.verticalHeight,
      watermarkText: ctx.config.watermarkText,
      musicPath: await musicFor(id, ["bright", "open", "calm"], path.join(ctx.config.outputDir, "music")),
    });
    return {
      format,
      topic: picks.map((pick) => dealKey(pick.deal)).join(SEPARATOR),
      video: {
        ...buildRadarVideo(script, picks, paid),
        videoPath: result.outputPath,
        durationSec: result.durationSec,
        warnings: [...(result.silent ? [SILENT_WARNING] : []), ...warnings, ...mediaWarnings, ...lengthWarning(result.durationSec)],
      },
    };
  },
};
