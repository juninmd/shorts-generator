import { CENTER_FOCUS, buildCropXExpression, edgePadFilter } from "./face-framing.js";
import type { FocusKeyframe } from "./focus-keyframes.js";
import { buildBrollGraph, type ResolvedBroll } from "./broll.js";
import type { CropBox } from "./letterbox.js";
import { punchInFilter } from "./zoom-cuts.js";
import { buildWideAwareFraming } from "./wide-layout.js";
import type { WideSpan } from "./wide-spans.js";

export interface FramingLayout {
  /** Video input label; "[cv]" when silence cuts were concatenated first. */
  videoInput?: string;
  /** Baked-in black bars to crop away before framing. */
  cropBox?: CropBox | null;
  /** Colour conversion filter (BT.601 source → BT.709 delivery), applied before scaling. */
  colorFilter?: string;
  /** Cutaways overlaid under the captions; inputs start at `firstInputIndex`. */
  broll?: { items: ResolvedBroll[]; firstInputIndex: number };
  /** Edited-timeline instants where the zoom-cut framing flips (zoom-cuts.ts). */
  zoomCuts?: number[];
  /** Stretches shown as the whole frame over a blurred copy (nobody to crop to). */
  wide?: WideSpan[];
}

export function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:");
}

export function buildSafeFramingFilter(
  subtitlePath: string,
  width: number,
  height: number,
  logoPath?: string | null,
  focus: number | FocusKeyframe[] = CENTER_FOCUS,
  layout: FramingLayout = {},
): string {
  const assPath = escapeFilterPath(subtitlePath);
  // Horizontal crop offset biased toward the speaker (a fixed 0..1 position or
  // tracked keyframes that pan between speakers); clamped to stay inside the frame.
  const cropX = buildCropXExpression(width, focus);
  // Zoom after the crop: hard-cut zoom changes at sentence starts (ZOOM_CUTS) or the opt-in
  // breathing punch-in (PUNCH_IN=true); see zoom-cuts.ts.
  const punchIn = punchInFilter(width, height, layout.zoomCuts);
  const box = layout.cropBox ? `crop=${layout.cropBox.width}:${layout.cropBox.height}:${layout.cropBox.x}:${layout.cropBox.y},` : "";
  const source = `${layout.videoInput ?? "[0:v]"}${box}${layout.colorFilter ?? ""}`;
  const crop = `scale=w='if(gt(iw/ih,${width}/${height}),-2,${width})':h='if(gt(iw/ih,${width}/${height}),${height},-2)':flags=lanczos+accurate_rnd,${edgePadFilter(width)},crop=${width}:${height}:${cropX}:(in_h-${height})/2${punchIn}`;
  const framed = `${buildWideAwareFraming(source, crop, width, height, layout.wide)},hqdn3d=1.5:1.5:3:3,unsharp=3:3:0.5:3:3:0.5,setsar=1`;
  const subtitled = `ass='${assPath}'[base]`;
  const items = layout.broll?.items ?? [];
  const baseVideo = items.length === 0
    ? `${framed},${subtitled}`
    : `${framed}[pre];${buildBrollGraph("[pre]", "[bro]", items, layout.broll!.firstInputIndex, width, height)};[bro]${subtitled}`;
  if (!logoPath) {
    return `${baseVideo};[base]copy[v]`;
  }
  return `${baseVideo};[1:v]scale=180:-1[logo];[base][logo]overlay=W-w-36:36[v]`;
}
