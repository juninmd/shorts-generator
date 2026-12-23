import { coversWholeClip, wideEnableExpression, type WideSpan } from "./wide-spans.js";

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/**
 * The whole source frame fitted inside the vertical canvas over a blurred,
 * scaled-up copy of itself (the classic blurred-background layout), so every
 * person of a wide shot stays visible. Reads `[wfg]`/`[wbg]`, writes `[wide]`.
 * The backdrop is blurred at 1/6 size: same look, a fraction of the cost.
 */
export function wideComposition(width: number, height: number): string {
  const smallW = even(width / 6);
  const smallH = even(height / 6);
  const backdrop = `[wbg]scale=${smallW}:${smallH}:force_original_aspect_ratio=increase,crop=${smallW}:${smallH},boxblur=6:2,scale=${width}:${height}:flags=bicubic,eq=brightness=-0.08,setsar=1[wback]`;
  const front = `[wfg]scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos+accurate_rnd,setsar=1[wfront]`;
  return `${backdrop};${front};[wback][wfront]overlay=(W-w)/2:(H-h)/2[wide]`;
}

/**
 * Framing graph with the wide fallback. `source` is the filter chain prefix
 * (input label plus pre-scaling filters), `crop` the speaker-crop chain, and
 * the result is left open (no output label) for the caller's finishing chain.
 * Without spans the plain crop chain is returned; a whole-clip span skips the
 * crop branch; otherwise the wide picture replaces the crop inside the spans.
 */
export function buildWideAwareFraming(
  source: string,
  crop: string,
  width: number,
  height: number,
  spans: WideSpan[] = [],
): string {
  if (spans.length === 0) return `${source}${crop}`;
  if (coversWholeClip(spans)) {
    return `${source}split=2[wfg][wbg];${wideComposition(width, height)};[wide]null`;
  }
  return `${source}split=3[fsrc][wfg][wbg];[fsrc]${crop}[fcrop];${wideComposition(width, height)};`
    + `[fcrop][wide]overlay=0:0:enable='${wideEnableExpression(spans)}'`;
}
