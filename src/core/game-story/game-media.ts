import fs from "node:fs";
import path from "node:path";
import { mediaKind } from "../achados/achados-product.js";
import { downloadImage } from "../generated/safe-media.js";
import type { SceneVisual } from "../generated/scene-video.js";
import { logger } from "../logger.js";
import type { Episode, Game } from "./game-types.js";

const MEDIA_FILE = /\.(?:mp4|mov|webm|mkv|png|jpe?g|webp)$/i;
const MAX_PER_SCENE = 3;
/** The same picture coming back later in the episode is framed differently. */
const FRAMINGS = [{ x: 0.5, zoom: 1 }, { x: 0.05, zoom: 1.35 }, { x: 0.95, zoom: 1.35 }, { x: 0.5, zoom: 1.7 }] as const;

/** The owner's recordings: `<GAME_MEDIA_DIR>/<game>/trem.mp4`, `trem-2.png`… The file name starts with the tag. */
export function ownerMedia(gameId: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const dir = path.join(env.GAME_MEDIA_DIR || "game-media", gameId);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((file) => MEDIA_FILE.test(file)).sort().map((file) => path.join(dir, file));
}

const hasTag = (file: string, tag: string): boolean => {
  const name = path.parse(file).name.toLowerCase();
  return name === tag || new RegExp(`^${tag}[-_ ]?\\d+$`).test(name);
};

/**
 * Pictures of each scene: every owner file for its tags, else the official screenshots, else a plain
 * backdrop. Moving clips come first because gameplay with commentary is what makes the video original.
 */
export async function sceneVisuals(
  game: Game,
  episode: Episode,
  cacheDir: string,
  download: typeof downloadImage = downloadImage,
): Promise<{ visuals: SceneVisual[][]; missing: string[] }> {
  const owned = ownerMedia(game.id);
  const cache = new Map<string, string | null>();
  const official = async (tag: string): Promise<string | null> => {
    const url = game.officialImages[tag];
    if (!url) return null;
    if (!cache.has(url)) {
      cache.set(url, await download(url, cacheDir, tag).catch((error) => {
        logger.warn({ tag, error: error instanceof Error ? error.message : String(error) }, "Official image unavailable");
        return null;
      }));
    }
    return cache.get(url)!;
  };
  const shown = new Map<string, number>();
  const framed = (file: string): SceneVisual => {
    const times = shown.get(file) ?? 0;
    shown.set(file, times + 1);
    return { file, crop: FRAMINGS[times % FRAMINGS.length]! };
  };
  const visuals: SceneVisual[][] = [];
  const missing: string[] = [];
  for (const scene of episode.scenes) {
    const own = scene.media.flatMap((tag) => owned.filter((file) => hasTag(file, tag)))
      .sort((a, b) => Number(mediaKind(b) === "clip") - Number(mediaKind(a) === "clip"));
    const files = own.length > 0 ? own : (await Promise.all(scene.media.map(official))).filter((file) => file !== null);
    if (files.length === 0) missing.push(scene.heading);
    visuals.push(files.length > 0 ? [...new Set(files)].slice(0, MAX_PER_SCENE).map(framed) : [{ file: null }]);
  }
  return { visuals, missing };
}
