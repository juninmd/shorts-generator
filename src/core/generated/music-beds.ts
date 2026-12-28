import path from "node:path";
import { ambientPadArgs } from "../trending/ambient-track.js";
import { pickBackgroundMusic } from "../audio-ducking.js";
import { runFfmpeg } from "../ffmpeg-run.js";
import fs from "node:fs";
import { pickBySeed } from "./pick.js";

/** Four-note chords (Hz). Synthesised from a formula, so no bed can ever get a Content ID claim. */
export const MUSIC_BEDS = {
  calm: [130.81, 164.81, 196, 246.94],
  dark: [110, 130.81, 164.81, 196],
  bright: [146.83, 185, 220, 277.18],
  tense: [98, 116.54, 146.83, 174.61],
  open: [130.81, 196, 261.63, 329.63],
} as const satisfies Record<string, readonly number[]>;

export type MusicBed = keyof typeof MUSIC_BEDS;

/**
 * Background music for a generated short: the owner's BGM_FILE/BGM_DIR when set, else a synthesised
 * bed chosen by the video's seed, because the same track under every video reads as mass production.
 */
export async function musicFor(seed: string, moods: readonly [MusicBed, ...MusicBed[]], dir: string): Promise<string> {
  const owned = pickBackgroundMusic();
  if (owned) return owned;
  const bed = pickBySeed(moods, seed);
  const file = path.join(dir, `bed-${bed}.mp3`);
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(dir, { recursive: true });
  await runFfmpeg(ambientPadArgs(120, file, MUSIC_BEDS[bed]), { outputPath: file });
  return file;
}
