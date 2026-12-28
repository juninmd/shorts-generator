import type { NarratedChapter } from "../comic/comic-types.js";
import { DELIVERY_SPECS } from "../delivery-spec.js";
import { AUDIO_SAMPLE_RATE, buildAudioEncoderArgs, buildVideoEncoderArgs } from "../encode-settings.js";
import { runFfmpeg } from "../ffmpeg-run.js";
import { mediaKind } from "../achados/achados-product.js";

const FPS = 30;
const SPEC = DELIVERY_SPECS.custom!;

/** One picture or clip on screen. `startSec` skips into a clip; `null` file = plain branded backdrop. */
export interface SceneVisual {
  readonly file: string | null;
  readonly startSec?: number;
  /** Fills the media area by cropping: `x` picks the side (0 to 1), `zoom` how close (1 = as wide as fits). */
  readonly crop?: { readonly x: number; readonly zoom: number };
  /** Text or data that must stay readable: never shown as a close-up. */
  readonly whole?: boolean;
}

export interface FrameSize {
  readonly width: number;
  readonly height: number;
}

/** Media area as a share of the frame: below the heading and above the captions on 9:16, nearly full on 16:9. */
function mediaBox({ width, height }: FrameSize) {
  return height > width
    ? { w: width, h: Math.round(height * 0.406), y: Math.round(height * 0.205) }
    : { w: Math.round(width * 0.9), h: Math.round(height * 0.72), y: Math.round(height * 0.08) };
}

const isGif = (file: string): boolean => file.toLowerCase().endsWith(".gif");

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
/** Slower than this a photo on a white background looks frozen; a card with text cannot lose its edges. */
const PHOTO_ZOOM = 0.14;
const TEXT_ZOOM = 0.07;

/** A still held for long looks frozen, so its second half becomes a close-up of the same picture. */
export function paceVisuals(visuals: readonly SceneVisual[], seconds: number): SceneVisual[] {
  if (seconds / visuals.length <= MAX_STILL_SECONDS) return [...visuals];
  return visuals.flatMap((visual) => {
    const still = visual.file && !visual.whole && !isGif(visual.file) && mediaKind(visual.file) !== "clip";
    return still ? [visual, { ...visual, crop: { x: 1 - (visual.crop?.x ?? 0.5), zoom: (visual.crop?.zoom ?? 1) + 0.45 } }] : [visual];
  });
}

/** The picture in front of a blurred copy of itself, whole unless the visual asks for a crop. */
function visualFilter(index: number, visual: SceneVisual, seconds: number, size: FrameSize): string {
  const { width, height } = size;
  if (!visual.file) return `[${index}:v]fps=${FPS},setsar=1,format=yuv420p[v${index}]`;
  const box = mediaBox(size);
  const still = mediaKind(visual.file) !== "clip" && !isGif(visual.file);
  const frames = Math.max(1, Math.round(seconds * FPS));
  const { crop } = visual;
  const fit = crop
    ? `scale=${Math.round(box.w * crop.zoom)}:${Math.round(box.h * crop.zoom)}:force_original_aspect_ratio=increase,crop=${box.w}:${box.h}:(iw-ow)*${crop.x}:(ih-oh)/2`
    : `scale=${box.w}:${box.h}:force_original_aspect_ratio=decrease`;
  const small = `${Math.round(width / 8) * 2}:${Math.round(height / 8) * 2}`;
  const frame =
    `[${index}:v]${still ? "" : `fps=${FPS},`}format=yuv420p,split[a${index}][b${index}];` +
    `[a${index}]scale=${small}:force_original_aspect_ratio=increase,crop=${small},gblur=sigma=12,eq=saturation=1.3,lutyuv=y=val*0.55+26,scale=${width}:${height}[bg${index}];` +
    `[b${index}]${fit}[fg${index}];` +
    `[bg${index}][fg${index}]overlay=(W-w)/2:${box.y}+(${box.h}-h)/2`;
  // Upscaled first because zoompan moves in whole pixels and would shake at 1x.
  const move = still
    ? `,scale=${width * 2}:${height * 2},zoompan=z='1+${visual.whole ? TEXT_ZOOM : PHOTO_ZOOM}*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih*0.35-(ih/zoom*0.35)':d=${frames}:s=${width}x${height}:fps=${FPS}`
    : "";
  return `${frame}${move},setsar=1,format=yuv420p[v${index}]`;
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
