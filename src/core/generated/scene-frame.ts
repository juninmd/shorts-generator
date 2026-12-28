import { mediaKind } from "../achados/achados-product.js";

export const FPS = 30;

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

/**
 * Media area as a share of the frame. On 9:16 it goes from the heading to the bottom edge, and a picture
 * shorter than `clear` (the part above the captions) is centred there. On 16:9 it is nearly the whole frame.
 */
function mediaBox({ width, height }: FrameSize) {
  return height > width
    ? { w: width, h: Math.round(height * 0.8), y: Math.round(height * 0.2), clear: Math.round(height * 0.47) }
    : { w: Math.round(width * 0.9), h: Math.round(height * 0.72), y: Math.round(height * 0.08), clear: Math.round(height * 0.72) };
}

export const isGif = (file: string): boolean => file.toLowerCase().endsWith(".gif");
const isStill = (file: string): boolean => mediaKind(file) !== "clip" && !isGif(file);

/** Slower than this a photo on a white background looks frozen; a card with text cannot lose its edges. */
const PHOTO_ZOOM = 0.14;
const TEXT_ZOOM = 0.07;
/** Share of the hidden width a full-screen picture travels sideways while it is shown. */
const PAN = 0.24;
/** The picture is already enlarged to fill 9:16, so its close-ups go in less than on 16:9. */
const FULL_SCREEN_ZOOM = 0.4;

/** Fills the whole vertical screen; a still slides towards the side it does not show yet. */
function fullScreen(index: number, file: string, crop: NonNullable<SceneVisual["crop"]>, seconds: number, { width, height }: FrameSize): string {
  const still = isStill(file);
  const frames = Math.max(1, Math.round(seconds * FPS));
  // Twice the size before sliding, because crop moves in whole pixels and would shake at 1x.
  const k = still ? 2 : 1;
  const zoom = k * (1 + (crop.zoom - 1) * FULL_SCREEN_ZOOM);
  const start = Math.min(1 - PAN / 2, Math.max(PAN / 2, crop.x)) + (crop.x > 0.5 ? PAN / 2 : -PAN / 2);
  const x = still ? `(iw-ow)*(${start.toFixed(3)}${crop.x > 0.5 ? "-" : "+"}${PAN}*n/${frames})` : `(iw-ow)*${crop.x}`;
  return `[${index}:v]${still ? "" : `fps=${FPS},`}scale=${Math.round(width * zoom)}:${Math.round(height * zoom)}:force_original_aspect_ratio=increase,` +
    `${still ? `loop=loop=${frames - 1}:size=1:start=0,settb=1/${FPS},setpts=N,` : ""}` +
    `crop=${width * k}:${height * k}:'${x}':(ih-oh)/2,scale=${width}:${height},fps=${FPS},setsar=1,format=yuv420p[v${index}]`;
}

/** The picture in front of a blurred copy of itself; on 9:16 a cropped one fills the screen instead. */
export function visualFilter(index: number, visual: SceneVisual, seconds: number, size: FrameSize): string {
  const { width, height } = size;
  if (!visual.file) return `[${index}:v]fps=${FPS},setsar=1,format=yuv420p[v${index}]`;
  if (visual.crop && height > width) return fullScreen(index, visual.file, visual.crop, seconds, size);
  const box = mediaBox(size);
  const still = isStill(visual.file);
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
    `[bg${index}][fg${index}]overlay=(W-w)/2:${box.y}+max(0\\,(${box.clear}-h)/2)`;
  // Upscaled first because zoompan moves in whole pixels and would shake at 1x.
  const move = still
    ? `,scale=${width * 2}:${height * 2},zoompan=z='1+${visual.whole ? TEXT_ZOOM : PHOTO_ZOOM}*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih*0.35-(ih/zoom*0.35)':d=${frames}:s=${width}x${height}:fps=${FPS}`
    : "";
  return `${frame}${move},setsar=1,format=yuv420p[v${index}]`;
}
