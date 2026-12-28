import fs from "node:fs";
import path from "node:path";
import type { NarratedChapter } from "./comic-types.js";
import { logger } from "../logger.js";
import { buildDuckingGraph } from "../audio-ducking.js";
import { runFfmpeg } from "../ffmpeg-run.js";
import { probeVideoStream } from "../ffmpeg-bin.js";
import { resolveColourPlan } from "../colour-plan.js";
import {
  AUDIO_SAMPLE_RATE,
  buildAudioEncoderArgs,
  buildVideoEncoderArgs,
} from "../encode-settings.js";
import { DELIVERY_SPECS } from "../delivery-spec.js";
const SPEC = DELIVERY_SPECS.custom!;
function escapeFilterPath(filePath: string): string {
  // A quoted filter value cannot hold ' : close the quote, emit an escaped quote, reopen.
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "'\\\\\\''");
}
/** A chapter without a voice still needs an audio stream, or the concat below drops the others. */
const audioInput = (chapter: NarratedChapter): string[] =>
  chapter.audioPath
    ? ["-i", chapter.audioPath]
    : ["-f", "lavfi", "-t", String(chapter.durationSec), "-i", `anullsrc=r=${AUDIO_SAMPLE_RATE}:cl=stereo`];
export async function renderChapterClip(
  chapter: NarratedChapter,
  outputPath: string,
  width: number,
  height: number,
): Promise<void> {
  if (chapter.videoPath) return renderFootageClip(chapter, chapter.videoPath, outputPath, width, height);
  const frames = Math.max(1, Math.round(chapter.durationSec * 30));
  // Ease-out cubic push-in anchored at the centre (zoompan defaults to the top-left corner, which
  // slides text off the right edge); 6% keeps on-screen text inside the safe margins.
  const zoomFilter =
    `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,` +
    `crop=${width * 2}:${height * 2},` +
    `zoompan=z='1+0.06*(1-pow(1-on/${frames},3))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${width}x${height}:fps=30`;
  const args = [
    "-y",
    "-loop", "1",
    "-i", chapter.imagePath,
    ...audioInput(chapter),
    "-vf", zoomFilter,
    "-t", String(chapter.durationSec),
    ...buildVideoEncoderArgs({ encoder: "libx264", spec: SPEC, quality: 18 }),
    ...buildAudioEncoderArgs(SPEC),
    "-shortest",
    outputPath,
  ];
  await runFfmpeg(args, { outputPath, maxBufferBytes: 16 * 1024 * 1024 });
}
async function renderFootageClip(
  chapter: NarratedChapter,
  videoPath: string,
  outputPath: string,
  width: number,
  height: number,
): Promise<void> {
  // The chapter is encoded as a delivery too, so an HDR or SD stock clip is not mislabelled.
  const source = await probeVideoStream(videoPath);
  const colour = await resolveColourPlan(source.color_space, source.color_transfer, "comic-footage");
  const fit = `${colour.filter}scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30`;
  const overlay = chapter.overlayPath
    ? ["-i", chapter.overlayPath, "-filter_complex", `[0:v]${fit}[bg];[bg][2:v]overlay=0:0[v]`, "-map", "[v]"]
    : ["-vf", fit, "-map", "0:v"];
  const args = [
    "-y",
    "-stream_loop", "-1",
    "-i", videoPath,
    ...audioInput(chapter),
    ...overlay,
    "-map", "1:a",
    "-t", String(chapter.durationSec),
    ...buildVideoEncoderArgs({ encoder: "libx264", spec: SPEC, quality: 18, tagBt709: colour.tagBt709 }),
    ...buildAudioEncoderArgs(SPEC),
    outputPath,
  ];
  await runFfmpeg(args, { outputPath, maxBufferBytes: 16 * 1024 * 1024 });
}
export async function concatChapterClips(
  clipPaths: string[],
  outputPath: string,
  workDir: string,
): Promise<void> {
  const listPath = path.join(workDir, "concat-list.txt");
  const listContent = clipPaths
    .map((clipPath) => `file '${path.resolve(clipPath).replace(/\\/g, "/")}'`)
    .join("\n");
  fs.writeFileSync(listPath, listContent, "utf-8");
  const args = [
    "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", listPath,
    "-c", "copy",
    "-movflags", "+faststart",
    outputPath,
  ];
  await runFfmpeg(args, { outputPath, maxBufferBytes: 16 * 1024 * 1024 });
}
export async function burnSubtitles(
  inputPath: string,
  subtitlePath: string,
  outputPath: string,
  music?: { path: string; durationSec: number },
): Promise<void> {
  const subtitles = `subtitles='${escapeFilterPath(subtitlePath)}'`;
  const source = await probeVideoStream(inputPath);
  const colour = await resolveColourPlan(source.color_space, source.color_transfer, "comic-burn");
  const encode = buildVideoEncoderArgs({ encoder: "libx264", spec: SPEC, quality: 20, tagBt709: colour.tagBt709 });
  const audio = buildAudioEncoderArgs(SPEC);
  const args = music
    ? [
      "-y",
      "-i", inputPath,
      "-stream_loop", "-1",
      "-i", music.path,
      "-filter_complex", `[0:v]${colour.filter}${subtitles}[v];${buildDuckingGraph({
        speechInput: "[0:a]", musicInput: "[1:a]", duration: music.durationSec,
      })}`,
      "-map", "[v]",
      "-map", "[aout]",
      "-t", String(music.durationSec),
      ...encode,
      ...audio,
      "-movflags", "+faststart",
      outputPath,
    ]
    : [
      "-y",
      "-i", inputPath,
      "-vf", `${colour.filter}${subtitles}`,
      ...encode,
      // No music to mix: the narration is already AAC at the delivery rate.
      "-c:a", "copy",
      "-movflags", "+faststart",
      outputPath,
    ];
  logger.info({ inputPath, outputPath, music: music?.path, sampleRate: AUDIO_SAMPLE_RATE }, "Burning comic subtitles");
  await runFfmpeg(args, { outputPath, maxBufferBytes: 16 * 1024 * 1024 });
}
