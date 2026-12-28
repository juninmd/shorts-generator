import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { SceneScriptBase } from "../generated/scene-script.js";

const GAMES_DIR = path.resolve("content", "games");
const slug = z.string().regex(/^[a-z0-9-]+$/);

const EpisodeSchema = SceneScriptBase.extend({
  id: slug,
  /** `media` lists picture tags in order of preference: see game-media.ts. */
  scenes: z.array(SceneScriptBase.shape.scenes.element.extend({ media: z.array(slug).min(1) })).min(4).max(7),
});

export const GameSchema = z.object({
  id: slug,
  name: z.string().min(2),
  publisher: z.string().min(2),
  /** Rights and origin of the pictures, added to every description. */
  notice: z.string().min(10),
  /** Where the story facts were checked. */
  sources: z.array(z.url()).min(1),
  officialImages: z.record(slug, z.url()),
  episodes: z.array(EpisodeSchema).min(1),
});
export type Game = z.infer<typeof GameSchema>;
export type Episode = Game["episodes"][number];

/** Every game with a reviewed script in content/games, in file name order. */
export function loadGames(dir = GAMES_DIR): Game[] {
  return fs.readdirSync(dir).filter((file) => file.endsWith(".json")).sort()
    .map((file) => GameSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, file), "utf-8"))));
}
