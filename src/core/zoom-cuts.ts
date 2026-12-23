import type { ShortClip } from "../types.js";

/** Zoomed-in state of the hard-cut zoom (+12% over the speaker crop). */
export const ZOOM_CUT_SCALE = 1.12;
/** At most one framing change per this many seconds (the clip start counts as a change). */
const MIN_GAP = 2.5;
/** No change this close to the end: a cut in the last second reads as a glitch. */
const END_CLEAR = 1;
/** Cut a hair before the first word so the new framing lands with the sentence. */
const LEAD = 0.05;

const ENDS_SENTENCE = /[.!?…]["'”’)\]]*$/;

/**
 * Sentence starts on the clip's (edited) timeline: the first word, every word after a full stop,
 * and every transcript segment start, de-duplicated within a tenth of a second.
 */
export function sentenceStarts(clip: Pick<ShortClip, "words" | "transcript" | "duration">): number[] {
  // Partial clips (no transcript at all) simply get no cuts.
  const words = clip.words ?? [];
  const fromWords = words
    .filter((word, index) => index === 0 || ENDS_SENTENCE.test(words[index - 1]!.word.trim()))
    .map((word) => word.start);
  const fromSegments = (clip.transcript ?? []).map((segment) => segment.start);
  const sorted = [...fromWords, ...fromSegments]
    .filter((time) => time > 0 && time < clip.duration)
    .sort((a, b) => a - b);
  return sorted.filter((time, index) => index === 0 || time - sorted[index - 1]! > 0.1);
}

/**
 * Instants (seconds, edited timeline) where the framing toggles between 1.0 and ZOOM_CUT_SCALE.
 * Greedy over the sentence starts, keeping MIN_GAP between changes; empty when ZOOM_CUTS=false.
 */
export function planZoomCuts(clip: Pick<ShortClip, "words" | "transcript" | "duration">): number[] {
  if (process.env.ZOOM_CUTS === "false") return [];
  const cuts: number[] = [];
  let last = 0;
  for (const start of sentenceStarts(clip)) {
    const at = Math.max(0, start - LEAD);
    if (at - last < MIN_GAP || at > clip.duration - END_CLEAR) continue;
    cuts.push(Number(at.toFixed(2)));
    last = at;
  }
  return cuts;
}

const centreCrop = (width: number, height: number): string =>
  `crop=${width}:${height}:(in_w-${width})/2:(in_h-${height})/2`;

/**
 * Filter appended right after the speaker crop. PUNCH_IN=true keeps the old breathing zoom
 * (+7% over an 8s cycle) and wins over zoom cuts; otherwise each planned cut flips the
 * framing between full and ZOOM_CUT_SCALE, centred on the current crop. "" = no zoom.
 */
export function punchInFilter(width: number, height: number, zoomCuts: number[] = []): string {
  if (process.env.PUNCH_IN === "true") {
    return `,scale=w='ceil(iw*(1+0.07*pow(sin(PI*t/8),2))/2)*2':h=-2:eval=frame:flags=lanczos,${centreCrop(width, height)}`;
  }
  if (zoomCuts.length === 0) return "";
  const flips = zoomCuts.map((time) => `gte(t,${time})`).join("+");
  const extra = (ZOOM_CUT_SCALE - 1).toFixed(2);
  return `,scale=w='ceil(iw*(1+${extra}*mod(${flips},2))/2)*2':h=-2:eval=frame:flags=lanczos,${centreCrop(width, height)}`;
}
