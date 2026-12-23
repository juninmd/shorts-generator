import fs from "node:fs";
import path from "node:path";
import type { ShortClip } from "../types.js";
import { logger } from "./logger.js";
import {
  buildFocusExpression, parseTrackerOutput, simplifyKeyframes, type FocusKeyframe,
} from "./focus-keyframes.js";
import { runBinary } from "./run-binary.js";
import {
  WHOLE_CLIP, followedKeyframes, wideFallbackEnabled, wideSpans, type WideSpan,
} from "./wide-spans.js";

/** Centered crop. Used when detection is disabled or fails. */
export const CENTER_FOCUS = 0.5;

function detectScriptPath(): string {
  return path.resolve(process.cwd(), "scripts", "detect_face.py");
}

/**
 * Find the horizontal position (0=left, 1=right) of the main speaker's face
 * within a clip so the vertical crop can keep them framed. Best-effort: returns
 * {@link CENTER_FOCUS} when speaker focusing is disabled, the helper is missing,
 * OpenCV is unavailable, or no face is found — preserving the centered crop.
 */
export async function detectSpeakerFocusX(
  inputPath: string,
  clip: Pick<ShortClip, "startTime" | "duration">,
): Promise<number> {
  if (process.env.SPEAKER_FOCUS === "false") return CENTER_FOCUS;
  return (await findStaticFocus(inputPath, clip)) ?? CENTER_FOCUS;
}

/** The static face position, or null when no face was found (or detection is unavailable). */
async function findStaticFocus(
  inputPath: string,
  clip: Pick<ShortClip, "startTime" | "duration">,
): Promise<number | null> {
  const script = detectScriptPath();
  if (!fs.existsSync(script)) return null;

  const python = process.env.PYTHON_BIN || "python3";
  try {
    const { stdout } = await runBinary(
      python,
      [script, inputPath, String(clip.startTime), String(clip.duration)],
      { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const value = Number.parseFloat(String(stdout).trim());
    if (!Number.isFinite(value)) return null;
    const focusX = Math.max(0, Math.min(1, value));
    logger.info({ inputPath, focusX }, "Speaker face detected, biasing crop");
    return focusX;
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      "Speaker face detection unavailable",
    );
    return null;
  }
}

/** Where the vertical crop looks, and the stretches shown wide because nobody could be followed. */
export interface SpeakerFocus {
  focus: number | FocusKeyframe[];
  wide: WideSpan[];
}

/**
 * Follow the active speaker through the clip: face detection plus mouth-motion
 * analysis per camera shot (scripts/track_speaker.py, which also gets the
 * camera cuts) yields focus keyframes so the vertical crop pans between people
 * as they take turns, plus the stretches where nobody could be followed.
 * Empty keyframes when tracking is disabled or unavailable.
 */
export async function trackSpeakerFocus(
  inputPath: string,
  clip: Pick<ShortClip, "startTime" | "duration">,
  cuts: number[] = [],
): Promise<{ keyframes: FocusKeyframe[]; wide: WideSpan[] }> {
  const none = { keyframes: [], wide: [] };
  if (process.env.SPEAKER_FOCUS === "false" || process.env.SPEAKER_TRACKING === "false") return none;
  const script = path.resolve(process.cwd(), "scripts", "track_speaker.py");
  if (!fs.existsSync(script)) return none;
  const cutArg = cuts.length > 0 ? [cuts.map((cut) => cut.toFixed(3)).join(",")] : [];
  try {
    const { stdout } = await runBinary(
      process.env.PYTHON_BIN || "python3",
      [script, inputPath, String(clip.startTime), String(clip.duration), ...cutArg],
      { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const samples = parseTrackerOutput(String(stdout));
    const keyframes = simplifyKeyframes(followedKeyframes(samples), cuts);
    const wide = wideSpans(samples, cuts);
    logger.info({ inputPath, keyframes: keyframes.length, wide: wide.length }, "Speaker tracked, panning crop");
    return { keyframes, wide };
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      "Speaker tracking unavailable, using static focus",
    );
    return none;
  }
}

/**
 * Tracked keyframes when available, otherwise the static single-position focus.
 * With WIDE_FALLBACK on (default), stretches with nobody to follow are shown
 * wide, and a clip where neither the tracker nor the static detector found a
 * face is shown wide instead of as a centre crop that may hold nobody.
 * SPEAKER_FOCUS=false keeps the plain centred crop.
 */
export async function resolveSpeakerFocus(
  inputPath: string,
  clip: Pick<ShortClip, "startTime" | "duration">,
  cuts: number[] = [],
): Promise<SpeakerFocus> {
  if (process.env.SPEAKER_FOCUS === "false") return { focus: CENTER_FOCUS, wide: [] };
  const wideOn = wideFallbackEnabled();
  const tracked = await trackSpeakerFocus(inputPath, clip, cuts);
  if (tracked.keyframes.length > 0) return { focus: tracked.keyframes, wide: wideOn ? tracked.wide : [] };
  const fixed = await findStaticFocus(inputPath, clip);
  if (fixed !== null) return { focus: fixed, wide: [] };
  if (wideOn) logger.info({ inputPath }, "No face to follow, showing the whole frame");
  return { focus: CENTER_FOCUS, wide: wideOn ? WHOLE_CLIP : [] };
}

/**
 * ffmpeg crop `x` expression keeping the focus point centered. The frame is
 * expected to carry {@link edgePadFilter} borders, so a speaker sitting at the
 * far left/right of a wide shot (podcast guests) still lands in the middle of
 * the vertical crop instead of the crop clamping at the frame edge.
 */
export function buildCropXExpression(width: number, focus: number | FocusKeyframe[]): string {
  const position = typeof focus === "number"
    ? Math.max(0, Math.min(1, focus)).toFixed(4)
    : `(${buildFocusExpression(focus)})`;
  return `'clip((in_w-${width})*${position}\\,0\\,in_w-${width})'`;
}

/** Extends the frame half a crop width on each side (edge pixels smeared) so edge speakers can be centered. */
export function edgePadFilter(width: number): string {
  const side = Math.ceil(width / 2);
  return `pad=iw+${side * 2}:ih:${side}:0,fillborders=left=${side}:right=${side}:mode=smear`;
}
