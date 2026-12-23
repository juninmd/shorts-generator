import type { BrandTemplate } from "./brand-template.js";
import { escapeAssText, formatASSTime } from "./subtitle-format.js";

/** Fits the 7%-of-height hook font across a 1080px frame with its box padding. */
const HOOK_LINE_CHARS = 18;
const HOOK_MAX_LINES = 3;

/** Greedy word wrap into at most HOOK_MAX_LINES lines (ASS `\N` separated), ellipsised when cut. */
export function wrapHook(title: string): string {
  const lines: string[] = [];
  for (const word of title.trim().split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= HOOK_LINE_CHARS) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  if (lines.length <= HOOK_MAX_LINES) return lines.map(escapeAssText).join("\\N");
  const kept = lines.slice(0, HOOK_MAX_LINES);
  kept[HOOK_MAX_LINES - 1] = `${kept[HOOK_MAX_LINES - 1]}…`;
  return kept.map(escapeAssText).join("\\N");
}

const dialogue = (start: number, end: number, style: string, text: string): string =>
  `Dialogue: 1,${formatASSTime(start)},${formatASSTime(end)},${style},,0,0,0,,${text}`;

/**
 * Hook card over the first seconds (hook line or title): pops in, fades out. When the short loops
 * (`seamless`), the card is already on screen at the first frame, matching the last one.
 */
export function hookEvent(title: string, brand: BrandTemplate, seamless = false): string {
  if (seamless) return dialogue(0, brand.hookSeconds, "Hook", `{\\fad(0,300)}${wrapHook(title)}`);
  const text = `{\\fad(150,300)\\fscx92\\fscy92\\t(0,220,\\fscx100\\fscy100)}${wrapHook(title)}`;
  return dialogue(0.15, brand.hookSeconds, "Hook", text);
}

/** Gap between the opening hook and its return, so the two cards never merge into one. */
const LOOP_MIN_GAP = 1;
/** How long the hook card is back on screen before the short ends and replays. */
const LOOP_SECONDS = 0.7;

/**
 * The opening hook card fades back in over the last moments: the final frame matches the first,
 * so the replay reads as one continuous loop instead of a restart.
 */
export function loopHookEvent(title: string, clipDuration: number, brand: BrandTemplate): string {
  if (clipDuration - LOOP_SECONDS < brand.hookSeconds + LOOP_MIN_GAP) return "";
  return dialogue(clipDuration - LOOP_SECONDS, clipDuration, "Hook", `{\\fad(250,0)}${wrapHook(title)}`);
}

/** Closing call to action over the last seconds. */
export function ctaEvent(clipDuration: number, brand: BrandTemplate): string {
  const start = Math.max(0, clipDuration - brand.ctaSeconds);
  const text = `{\\fad(200,0)\\fscx85\\fscy85\\t(0,260,\\fscx100\\fscy100)}${escapeAssText(brand.cta)}`;
  return dialogue(start, clipDuration, "Cta", text);
}

/** Presenter name tag sliding in from the left, shortly after the start. */
export function lowerThirdEvent(name: string, height: number): string {
  const y = Math.round(height * 0.72);
  const text = `{\\move(-500,${y},60,${y},0,350)\\fad(0,250)}${escapeAssText(name)}`;
  return dialogue(0.9, 4.6, "LowerThird", text);
}
