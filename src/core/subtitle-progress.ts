import type { BrandTemplate } from "./brand-template.js";
import { assInlineColor, formatASSTime } from "./subtitle-format.js";

/** Bar thickness: 0.6% of the frame height (12px at 1920), never thinner than 6px. */
export function progressBarHeight(height: number): number {
  return Math.max(6, Math.round(height * 0.006));
}

const rect = (width: number, height: number): string => `m 0 0 l ${width} 0 l ${width} ${height} l 0 ${height}`;

/**
 * Progress bar along the top edge: a translucent track plus a fill in the brand highlight colour
 * whose clip grows from 0 to the full width over the clip, so viewers see how little is left.
 */
export function progressBarEvents(duration: number, width: number, height: number, brand: BrandTemplate): string[] {
  if (!(duration > 0)) return [];
  const barHeight = progressBarHeight(height);
  const span = `${formatASSTime(0)},${formatASSTime(duration)}`;
  const shape = rect(width, barHeight);
  const base = "\\an7\\pos(0,0)\\bord0\\shad0";
  const fillMs = Math.round(duration * 1000);
  const fill = `${base}\\1c${assInlineColor(brand.highlightColor)}\\clip(0,0,0,${barHeight})\\t(0,${fillMs},\\clip(0,0,${width},${barHeight}))`;
  return [
    `Dialogue: 2,${span},Bar,,0,0,0,,{${base}\\1c&H000000&\\1a&H90&\\p1}${shape}`,
    `Dialogue: 3,${span},Bar,,0,0,0,,{${fill}\\p1}${shape}`,
  ];
}
