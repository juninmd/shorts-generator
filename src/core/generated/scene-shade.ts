import { formatASSTime } from "../subtitle-format.js";
import type { FrameSize } from "./scene-frame.js";

/** Soft dark bands behind the captions and, on 9:16, the heading: a full-screen picture may be a bright sky there. */
export function withShade(ass: string, duration: number, { width, height }: FrameSize): string {
  const band = (top: number, bottom: number): string => {
    const shape = `m 0 0 l ${width + 400} 0 l ${width + 400} ${bottom - top} l 0 ${bottom - top}`;
    return `Dialogue: 0,${formatASSTime(0)},${formatASSTime(duration)},Default,,0,0,0,,` +
      `{\\an7\\pos(-200,${top})\\bord0\\shad0\\blur80\\1c&H000000&\\1a&H70&\\p1}${shape}{\\p0}`;
  };
  const heading = height > width ? [band(-300, Math.round(height * 0.19))] : [];
  const bands = [...heading, band(Math.round(height * 0.68), height + 300)].join("\n");
  // First among the events, so everything else on the same layer is drawn over it.
  return ass.replace(/(\[Events\]\r?\nFormat:[^\n]*\n)/, (events) => `${events}${bands}\n`);
}
