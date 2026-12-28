import path from "node:path";
import type { HistoryItem } from "../generated/content-history.js";
import { lengthWarning, SILENT_WARNING, type Flow, type FlowContext, type FlowResult } from "../generated/flow-types.js";
import { musicFor } from "../generated/music-beds.js";
import { renderSceneShort, type Scene } from "../generated/scene-short.js";
import { buildCompilationVideo, buildEpisodeVideo } from "./game-copy.js";
import { sceneVisuals } from "./game-media.js";
import { loadGames, type Episode, type Game } from "./game-types.js";

const LONG = "completo";

export interface NextStory {
  readonly game: Game;
  /** Absent for the horizontal video that joins every episode. */
  readonly episode?: Episode;
}

export const storyKey = ({ game, episode }: NextStory): string => `${game.id}/${episode?.id ?? LONG}`;

/** Episodes in order, then the full story, then the next game. */
export function nextStory(games: readonly Game[], history: readonly HistoryItem[], wanted?: string): NextStory {
  const done = new Set(history.map((item) => item.key));
  const all = games.flatMap((game): NextStory[] => [...game.episodes.map((episode) => ({ game, episode })), { game }]);
  const next = all.find((story) => (wanted ? storyKey(story) === wanted : !done.has(storyKey(story))));
  if (!next) throw new Error(wanted ? `História "${wanted}" não existe em content/games. Use: ${all.map(storyKey).join(", ")}` : "Todas as histórias já foram feitas; adicione outro jogo em content/games");
  return next;
}

async function episodeScenes(game: Game, episode: Episode, cacheDir: string): Promise<{ scenes: Scene[]; missing: string[] }> {
  const { visuals, missing } = await sceneVisuals(game, episode, cacheDir);
  return { scenes: episode.scenes.map((scene, i) => ({ ...scene, visuals: visuals[i]! })), missing };
}

/** The whole story without the "next part" endings, except the last one. */
async function compilationScenes(game: Game, cacheDir: string): Promise<{ scenes: Scene[]; missing: string[] }> {
  const parts = [];
  for (const episode of game.episodes) parts.push(await episodeScenes(game, episode, cacheDir));
  return {
    scenes: parts.flatMap(({ scenes }, i) => (i === parts.length - 1 ? scenes : scenes.slice(0, -1))),
    missing: parts.flatMap((part) => part.missing),
  };
}

export const gameFlow: Flow = {
  name: "game",
  // Monday, Wednesday and Friday: the longest gap is three days.
  idleAfterHours: 74,
  ordered: true,
  async run(ctx: FlowContext): Promise<FlowResult> {
    const story = nextStory(loadGames(), await ctx.history.recent(), ctx.topic);
    const { game, episode } = story;
    const cacheDir = path.join(ctx.config.tempDir, "games", game.id);
    const { scenes, missing } = episode ? await episodeScenes(game, episode, cacheDir) : await compilationScenes(game, cacheDir);
    const part = episode ? game.episodes.indexOf(episode) + 1 : 0;
    const id = storyKey(story).replace("/", "-");
    const { verticalWidth, verticalHeight, outputDir, watermarkText } = ctx.config;
    const result = await renderSceneShort({
      id,
      title: episode?.title ?? `${game.name}: a história completa`,
      badge: `${game.name.toUpperCase()} · PARTE ${part} DE ${game.episodes.length}`,
      brand: "game-talk-arena",
      firstVoice: "edge",
      scenes,
    }, {
      outputDir,
      watermarkText,
      width: episode ? verticalWidth : verticalHeight,
      height: episode ? verticalHeight : verticalWidth,
      musicPath: await musicFor(id, ["dark", "tense", "calm"], path.join(outputDir, "music")),
    });
    return {
      format: episode ? "episode" : LONG,
      topic: storyKey(story),
      video: {
        ...(episode ? buildEpisodeVideo(game, episode, part) : buildCompilationVideo(game)),
        videoPath: result.outputPath,
        durationSec: result.durationSec,
        warnings: [
          ...(result.silent ? [SILENT_WARNING] : []),
          ...(missing.length > 0 ? [`Cenas sem imagem do jogo: ${missing.join(", ")}`] : []),
          ...(episode ? lengthWarning(result.durationSec) : []),
        ],
      },
    };
  },
};
