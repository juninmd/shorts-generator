import type { NarratedChapter } from "../comic/comic-types.js";
import { DELIVERY_SPECS } from "../delivery-spec.js";
import { AUDIO_SAMPLE_RATE, buildAudioEncoderArgs, buildVideoEncoderArgs } from "../encode-settings.js";
import { runFfmpeg } from "../ffmpeg-run.js";
import { mediaKind } from "../achados/achados-product.js";
import { FPS, isGif, visualFilter, type FrameSize, type SceneVisual } from "./scene-frame.js";

export type { FrameSize, SceneVisual } from "./scene-frame.js";

const SPEC = DELIVERY_SPECS.custom!;

function inputArgs(visual: SceneVisual, seconds: number, size: FrameSize): string[] {
  const length = ["-t", seconds.toFixed(3)];
  if (!visual.file) {
    return ["-f", "lavfi", ...length, "-i", `gradients=s=${size.width}x${size.height}:r=${FPS}:c0=0x101828:c1=0x1d4ed8:nb_colors=2:speed=0.02`];
  }
  if (mediaKind(visual.file) === "clip") {
    return ["-stream_loop", "-1", "-ss", String(visual.startSec ?? 0), ...length, "-i", visual.file];
  }
  // A still is read once: zoompan makes its frames, so the blur is not computed 30 times a second.
  return isGif(visual.file) ? ["-ignore_loop", "0", ...length, "-i", visual.file] : ["-i", visual.file];
}

const MAX_STILL_SECONDS = 4.5;

/** A still held for long looks frozen, so its second half becomes a close-up of the same picture. */
export function paceVisuals(visuals: readonly SceneVisual[], seconds: number): SceneVisual[] {
  if (seconds / visuals.length <= MAX_STILL_SECONDS) return [...visuals];
  return visuals.flatMap((visual) => {
    const still = visual.file && !visual.whole && !isGif(visual.file) && mediaKind(visual.file) !== "clip";
    return still ? [visual, { ...visual, crop: { x: 1 - (visual.crop?.x ?? 0.5), zoom: (visual.crop?.zoom ?? 1) + 0.45 } }] : [visual];
  });
}

/** ffmpeg arguments for one narrated scene; its visuals share the time equally, each with a hard cut. */
export function sceneClipArgs(chapter: NarratedChapter, visuals: readonly SceneVisual[], outputPath: string, size: FrameSize): string[] {
  const seconds = chapter.durationSec / visuals.length;
  const audio = chapter.audioPath
    ? ["-i", chapter.audioPath]
    : ["-f", "lavfi", "-t", String(chapter.durationSec), "-i", `anullsrc=r=${AUDIO_SAMPLE_RATE}:cl=stereo`];
  const filters = visuals.map((visual, i) => visualFilter(i, visual, seconds, size)).join(";");
  const joined = visuals.map((_, i) => `[v${i}]`).join("");
  return [
    "-y",
    ...visuals.flatMap((visual) => inputArgs(visual, seconds, size)),
    ...audio,
    "-filter_complex", `${filters};${joined}concat=n=${visuals.length}:v=1:a=0[v]`,
    "-map", "[v]", "-map", `${visuals.length}:a`,
    "-t", String(chapter.durationSec),
    ...buildVideoEncoderArgs({ encoder: "libx264", spec: SPEC, quality: 18 }),
    ...buildAudioEncoderArgs(SPEC),
    outputPath,
  ];
}

export async function renderSceneClip(
  chapter: NarratedChapter,
  visuals: readonly SceneVisual[],
  outputPath: string,
  size: FrameSize,
): Promise<void> {
  await runFfmpeg(sceneClipArgs(chapter, paceVisuals(visuals, chapter.durationSec), outputPath, size), { outputPath, maxBufferBytes: 16 * 1024 * 1024 });
}
