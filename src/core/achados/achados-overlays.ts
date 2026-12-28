import type { BrandTemplate } from "../brand-template.js";
import type { TranscriptSegment } from "../../types.js";
import { assInlineColor, escapeAssText, formatASSTime } from "../subtitle-format.js";
import type { AchadosScene } from "./achados-script.js";

/** Shown for the whole video (CONAR / platform paid-promotion disclosure). */
export const DISCLOSURE_TEXT = "PUBLICIDADE · LINK DE AFILIADO";

/** Safe zone for 1080x1920: nothing above 10% (status bar) or below 80% (Shorts UI). */
export const BADGE = { centerY: 228, height: 56, fontSize: 36 } as const;
export const HEADING_TOP = 285;

/** Poppins ExtraBold caps measured in libass at ≈0.36 of the font size per character; sizes the boxes behind text. */
const textWidth = (text: string, fontSize: number): number => Math.round(text.length * fontSize * 0.36);

const event = (layer: number, start: number, end: number, text: string): string =>
  `Dialogue: ${layer},${formatASSTime(start)},${formatASSTime(end)},Default,,0,0,0,,${text}`;

/** Filled rectangle drawn with ASS vector commands, top-left at (x, y). */
function box(x: number, y: number, w: number, h: number, colour: string, alpha: string): string {
  return `{\\an7\\pos(${x},${y})\\bord0\\shad0\\1c${colour}\\1a&H${alpha}&\\p1}m 0 0 l ${w} 0 l ${w} ${h} l 0 ${h}{\\p0}`;
}

/** Translucent pill + small caps line at the top of the safe zone, from 0 to the end. */
export function disclosureEvents(duration: number, width: number, brand: BrandTemplate, label = DISCLOSURE_TEXT): string[] {
  const w = textWidth(label, BADGE.fontSize) + 56;
  const x = Math.round((width - w) / 2);
  const y = BADGE.centerY - BADGE.height / 2;
  const text = `{\\an5\\pos(${width / 2},${BADGE.centerY})\\fn${brand.font}\\fs${BADGE.fontSize}\\bord0\\shad0\\1c&HFFFFFF&}${escapeAssText(label)}`;
  return [event(3, 0, duration, box(x, y, w, BADGE.height, "&H000000&", "50")), event(4, 0, duration, text)];
}

/**
 * One heading per scene under the badge: the hook is larger and in the brand highlight colour,
 * the CTA sits on a solid highlight box with dark text, the rest are white with an outline.
 */
export function headingEvents(
  scenes: readonly Pick<AchadosScene, "role" | "heading">[],
  segments: readonly TranscriptSegment[],
  width: number,
  brand: BrandTemplate,
): string[] {
  return scenes.flatMap((scene, index) => {
    const segment = segments[index];
    if (!segment) return [];
    const heading = escapeAssText(scene.heading.toUpperCase());
    const size = scene.role === "hook" ? 116 : 96;
    const pop = "\\fad(120,0)\\fscx88\\fscy88\\t(0,200,\\fscx100\\fscy100)";
    const base = `\\an8\\pos(${width / 2},${HEADING_TOP})\\fn${brand.font}\\fs${size}`;
    if (scene.role === "cta") {
      const w = Math.min(width - 60, textWidth(heading, size) + 70);
      const plate = box(Math.round((width - w) / 2), HEADING_TOP - 6, w, Math.round(size * 0.95), assInlineColor(brand.highlightColor), "00");
      return [
        event(2, segment.start, segment.end, plate.replace("{", "{\\fad(120,0)")),
        event(3, segment.start, segment.end, `{${base}${pop}\\bord0\\shad0\\1c&H000000&}${heading}`),
      ];
    }
    const colour = scene.role === "hook" ? assInlineColor(brand.highlightColor) : "&HFFFFFF&";
    return [event(2, segment.start, segment.end, `{${base}${pop}\\bord6\\shad2\\3c&H000000&\\1c${colour}}${heading}`)];
  });
}
