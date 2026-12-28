import path from "node:path";
import type { ComicShortResult } from "../comic/comic-types.js";
import type { HistoryItem } from "../generated/content-history.js";
import type { FlowContext } from "../generated/flow-types.js";
import { musicFor } from "../generated/music-beds.js";
import { slugify } from "../generated/pick.js";
import { downloadImage } from "../generated/safe-media.js";
import { renderSceneShort, type Scene } from "../generated/scene-short.js";
import { sceneScriptSchema, type SceneScript } from "../generated/scene-script.js";
import type { SceneVisual } from "../generated/scene-video.js";
import { logger } from "../logger.js";
import { buildRepoPrompt, DEV_WORDS } from "./dev-prompts.js";
import type { RepoDossier } from "./repo-source.js";

const MAX_IMAGES = 6;
/** Only GitHub's own hosts: a README author controls any other address and could point it at our network. */
const isGithubImage = (url: string): boolean => /^(github\.com|(.+\.)?githubusercontent\.com|opengraph\.githubassets\.com)$/.test(new URL(url).hostname);

/** Pictures of the project's README; the social card GitHub draws for every repository opens the video. */
async function repoVisuals(dossier: RepoDossier, dir: string): Promise<SceneVisual[]> {
  const card = `https://opengraph.githubassets.com/1/${dossier.repo.fullName}`;
  const urls = [...new Set([card, ...dossier.sections.flatMap((s) => s.images.map((i) => i.url))])].filter(isGithubImage);
  const visuals: SceneVisual[] = [];
  for (const [index, url] of urls.entries()) {
    if (visuals.length >= MAX_IMAGES) break;
    try {
      // A close-up of the card would cut the project name in half.
      visuals.push({ file: await downloadImage(url, dir, `shot-${index + 1}`), whole: url === card });
    } catch (error) {
      logger.warn({ url, error: error instanceof Error ? error.message : String(error) }, "Skipping a README image");
    }
  }
  return visuals;
}

/** One picture per scene in reading order; the project card returns at the end, next to the call to action. */
export function assignVisuals(script: SceneScript, visuals: readonly SceneVisual[]): Scene[] {
  const plain: SceneVisual = { file: null };
  const [card = plain, ...shots] = visuals;
  return script.scenes.map((scene, index) => {
    const framing = index === 0 || index === script.scenes.length - 1 || shots.length === 0;
    return { ...scene, visuals: [framing ? card : shots[(index - 1) % shots.length]!] };
  });
}

export async function renderRepoShort(
  ctx: FlowContext,
  history: HistoryItem[],
  dossier: RepoDossier,
): Promise<{ title: string; hashtags: string[]; narration: string[]; question: string; result: ComicShortResult }> {
  const { script, engine } = await ctx.write<SceneScript>({
    schema: sceneScriptSchema({ ...DEV_WORDS, facts: dossier.facts, history }),
    prompt: buildRepoPrompt(dossier, history),
  });
  logger.info({ repo: dossier.repo.fullName, title: script.title, engine }, "Repository script ready");
  const id = `repo-${slugify(dossier.repo.fullName)}`;
  const visuals = await repoVisuals(dossier, path.join(ctx.config.tempDir, "dev", id));
  const result = await renderSceneShort({
    id, title: script.title, badge: "REPOSITÓRIO DA SEMANA", brand: "antonio-code", scenes: assignVisuals(script, visuals),
  }, {
    outputDir: ctx.config.outputDir,
    width: ctx.config.verticalWidth,
    height: ctx.config.verticalHeight,
    watermarkText: ctx.config.watermarkText,
    musicPath: await musicFor(id, ["bright", "open", "calm"], path.join(ctx.config.outputDir, "music")),
  });
  return { title: script.title, hashtags: script.hashtags, narration: script.scenes.map((s) => s.narration), question: script.question, result };
}
