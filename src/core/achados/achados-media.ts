import fs from "node:fs";
import path from "node:path";
import type { ComicBook, ComicChapter } from "../comic/comic-types.js";
import { ffmpegBin } from "../ffmpeg-bin.js";
import { buildFontEnv } from "../ffmpeg-env.js";
import { runBinary } from "../run-binary.js";
import { mediaKind } from "./achados-product.js";
import type { AchadosScript } from "./achados-script.js";

/** Product photo area: below the heading (y≈285-400) and above the karaoke captions (y≈1150). */
export const PHOTO_BOX = { width: 960, height: 680, top: 420 } as const;

/**
 * Any photo (square, landscape, portrait) becomes a 1080x1920 frame: a blurred, darkened cover
 * of itself behind, the whole product in front. Nothing is cropped off the product.
 */
export function framePhotoArgs(photo: string, output: string): string[] {
  const { width, height, top } = PHOTO_BOX;
  return [
    "-y", "-i", photo,
    "-filter_complex",
    "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,gblur=sigma=40,eq=brightness=-0.18[bg];" +
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:${top}`,
    "-frames:v", "1", output,
  ];
}

/**
 * Which media each scene shows: in order, cycling, never the same file twice in a row (a visible
 * cut per scene); the proof scene prefers a clip when there is one.
 */
export function assignMedia(script: AchadosScript, media: readonly string[]): string[] {
  const clip = media.find((m) => mediaKind(m) === "clip");
  const picks: string[] = [];
  for (const [index, scene] of script.scenes.entries()) {
    let pick = scene.role === "proof" && clip ? clip : media[index % media.length]!;
    if (scene.role !== "proof" && pick === picks.at(-1)) pick = media[(index + 1) % media.length]!;
    picks.push(pick);
  }
  return picks;
}

async function ffmpeg(args: string[]): Promise<void> {
  await runBinary(ffmpegBin(), args, { maxBuffer: 8 * 1024 * 1024, env: buildFontEnv() });
}

/** Script + media → narrated book for the comic engine (photo = framed still, clip = footage). */
export async function buildAchadosBook(
  id: string,
  script: AchadosScript,
  media: readonly string[],
  workDir: string,
): Promise<ComicBook> {
  for (const file of media) {
    if (!fs.existsSync(file)) throw new Error(`Mídia do produto não encontrada: ${file}`);
  }
  fs.mkdirSync(workDir, { recursive: true });
  const framed = new Map<string, string>();
  const backdrop = path.join(workDir, "backdrop.png");
  const picks = assignMedia(script, media);
  const chapters: ComicChapter[] = [];
  for (const [index, scene] of script.scenes.entries()) {
    const file = picks[index]!;
    const chapter: ComicChapter = { id: `scene${index + 1}`, title: scene.heading, narrationText: scene.narration, imagePath: backdrop };
    if (mediaKind(file) === "clip") {
      if (!fs.existsSync(backdrop)) await ffmpeg(["-y", "-f", "lavfi", "-i", "color=c=0x111111:s=1080x1920", "-frames:v", "1", backdrop]);
      chapter.videoPath = file;
    } else {
      if (!framed.has(file)) {
        const out = path.join(workDir, `photo${framed.size + 1}.png`);
        await ffmpeg(framePhotoArgs(file, out));
        framed.set(file, out);
      }
      chapter.imagePath = framed.get(file)!;
    }
    chapters.push(chapter);
  }
  return { id, title: script.title, chapters };
}
