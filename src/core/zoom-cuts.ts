import type { ShortClip } from "../types.js";

/** Zoomed-in state of the hard-cut zoom (+12% over the speaker crop). */
export const ZOOM_CUT_SCALE = 1.12;
/** At most one framing change per this many seconds (the clip start counts as a change). */
const MIN_GAP = 2.5;
/** Longest stretch without a change: a run-on sentence gets a cut at a pause before this. */
const MAX_STILL = 6;
/** Silence between two words that is heard as a pause, so a cut there does not land mid-phrase. */
const PAUSE = 0.25;
/** No change this close to the end: a cut in the last second reads as a glitch. */
const END_CLEAR = 1;
/** Cut a hair before the first word so the new framing lands with the sentence. */
const LEAD = 0.05;

const ENDS_SENTENCE = /[.!?…]["'”’)\]]*$/;
const ENDS_CLAUSE = /[,;:–—]["'”’)\]]*$/;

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
 * Latest word start in [from, to] that follows a comma or an audible pause; without one, the
 * latest word start. Undefined when nobody speaks in the window.
 */
function clauseStart(words: ShortClip["words"], from: number, to: number): number | undefined {
  const inWindow = words
    .map((word, index) => ({ start: word.start, previous: words[index - 1] }))
    .filter(({ start }) => start >= from && start <= to);
  const clauses = inWindow.filter(({ start, previous }) =>
    previous !== undefined && (ENDS_CLAUSE.test(previous.word.trim()) || start - previous.end >= PAUSE));
  return (clauses.at(-1) ?? inWindow.at(-1))?.start;
}

/**
 * Instants (seconds, edited timeline) where the framing toggles between 1.0 and ZOOM_CUT_SCALE.
 * Greedy over the sentence starts, keeping MIN_GAP between changes; a sentence that would hold
 * the framing longer than MAX_STILL is split at a clause. Empty when ZOOM_CUTS=false.
 */
export function planZoomCuts(clip: Pick<ShortClip, "words" | "transcript" | "duration">): number[] {
  if (process.env.ZOOM_CUTS === "false") return [];
  const end = clip.duration - END_CLEAR;
  const sentences = sentenceStarts(clip).map((start) => start - LEAD);
  const cuts: number[] = [];
  let last = 0;
  while (last < end) {
    const sentence = sentences.find((at) => at - last >= MIN_GAP && at <= end);
    const still = (sentence ?? end) - last > MAX_STILL;
    // Leave MIN_GAP before the next sentence, so the split never costs the cut that opens it.
    const latest = Math.min(last + MAX_STILL, sentence === undefined ? end : sentence - MIN_GAP);
    const clause = still
      ? clauseStart(clip.words ?? [], last + MIN_GAP + LEAD, latest + LEAD)
      : undefined;
    const at = clause === undefined ? sentence : clause - LEAD;
    if (at === undefined) break;
    cuts.push(Number(at.toFixed(2)));
    last = at;
  }
  return cuts;
}

/**
 * Per-frame scale plus a crop centred on it. The crop offset is computed from the same zoom
 * factor: `in_w` inside `crop` keeps the size of the first frame, so `(in_w-out_w)/2` stayed 0
 * and every zoomed stretch showed the top-left corner instead of the speaker.
 */
const centredZoom = (width: number, height: number, factor: string): string => {
  const scaledWidth = `ceil(${width}*(${factor})/2)*2`;
  const x = `(${scaledWidth}-${width})/2`;
  return `,scale=w='${scaledWidth}':h=-2:eval=frame:flags=lanczos`
    + `,crop=${width}:${height}:x='${x}':y='${x}*${height}/${width}'`;
};

/**
 * Filter appended right after the speaker crop. PUNCH_IN=true keeps the old breathing zoom
 * (+7% over an 8s cycle) and wins over zoom cuts; otherwise each planned cut flips the
 * framing between full and ZOOM_CUT_SCALE, centred on the current crop. "" = no zoom.
 */
export function punchInFilter(width: number, height: number, zoomCuts: number[] = []): string {
  if (process.env.PUNCH_IN === "true") {
    return centredZoom(width, height, "1+0.07*pow(sin(PI*t/8),2)");
  }
  if (zoomCuts.length === 0) return "";
  const flips = zoomCuts.map((time) => `gte(t,${time})`).join("+");
  const extra = (ZOOM_CUT_SCALE - 1).toFixed(2);
  return centredZoom(width, height, `1+${extra}*mod(${flips},2)`);
}
