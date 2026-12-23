import type { FocusKeyframe, TrackerSample } from "./focus-keyframes.js";
import { remapTime, type KeepRange } from "./silence-cuts.js";

/**
 * Wide fallback: stretches of the clip (seconds) where the speaker tracker found
 * nobody the vertical crop could follow (no face in the shot, or only a stray
 * detection). Those stretches show the whole frame over a blurred copy of itself
 * instead of a crop of an empty table. `end` is Infinity when it runs to the end.
 */
export interface WideSpan {
  start: number;
  end: number;
}

/** WIDE_FALLBACK=false keeps the crop everywhere (the pre-fallback behaviour). */
export function wideFallbackEnabled(): boolean {
  return process.env.WIDE_FALLBACK !== "false";
}

/** The whole clip shown wide. */
export const WHOLE_CLIP: WideSpan[] = [{ start: 0, end: Number.POSITIVE_INFINITY }];

/** A boundary between two samples: the camera cut between them, else their midpoint. */
function boundary(before: number, after: number, cuts: number[]): number {
  return cuts.find((cut) => cut > before && cut <= after) ?? (before + after) / 2;
}

/** Merged spans covering the tracker samples that have no speaker position. */
export function wideSpans(samples: TrackerSample[], cuts: number[] = []): WideSpan[] {
  const spans: WideSpan[] = [];
  samples.forEach((sample, index) => {
    if (sample.x !== null) return;
    const before = samples[index - 1];
    const after = samples[index + 1];
    const start = before ? boundary(before.t, sample.t, cuts) : 0;
    const end = after ? boundary(sample.t, after.t, cuts) : Number.POSITIVE_INFINITY;
    const last = spans.at(-1);
    if (last && last.end >= start) last.end = end;
    else spans.push({ start, end });
  });
  return spans;
}

/**
 * Crop positions for every sample. A sample without a speaker takes the next
 * followed position (else the previous one) so the hidden crop is already in
 * place when the wide stretch ends. Empty when nobody was followed at all.
 */
export function followedKeyframes(samples: TrackerSample[]): FocusKeyframe[] {
  const known = samples.filter((sample): sample is FocusKeyframe => sample.x !== null);
  if (known.length === 0) return [];
  return samples.map((sample) => ({
    t: sample.t,
    x: sample.x ?? (known.find((k) => k.t > sample.t) ?? known.at(-1)!).x,
  }));
}

/** Spans on the edited (silence-cut) timeline; spans that were cut away entirely disappear. */
export function remapSpans(spans: WideSpan[], ranges?: KeepRange[]): WideSpan[] {
  if (!ranges) return spans;
  return spans
    .map((span) => ({
      start: remapTime(span.start, ranges),
      end: Number.isFinite(span.end) ? remapTime(span.end, ranges) : span.end,
    }))
    .filter((span) => span.end > span.start);
}

/** True when the spans cover the whole clip, so no crop branch is needed. */
export function coversWholeClip(spans: WideSpan[]): boolean {
  return spans.length === 1 && spans[0]!.start <= 0 && !Number.isFinite(spans[0]!.end);
}

/** ffmpeg timeline expression (variable `t`) that is non-zero inside the spans. */
export function wideEnableExpression(spans: WideSpan[]): string {
  const num = (value: number) => value.toFixed(3);
  return spans
    .map((span) => (Number.isFinite(span.end)
      ? `between(t\\,${num(span.start)}\\,${num(span.end)})`
      : `gte(t\\,${num(span.start)})`))
    .join("+");
}
