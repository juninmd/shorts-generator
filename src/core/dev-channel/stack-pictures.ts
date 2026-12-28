import { probeVideoStream } from "../ffmpeg-bin.js";
import { runFfmpeg } from "../ffmpeg-run.js";

/** The media area of a vertical scene, down to the bottom edge; the captions go over the second picture. */
const WIDTH = 1080;
const HEIGHT = 1536;
/** Less room than this below the first picture shows nothing useful of the second. */
const MIN_BELOW = 400;

/** Two landscape pictures as one tall one: the first whole, the second filling the rest. Null when the first is not wide. */
export async function stackPictures(top: string, below: string, out: string): Promise<string | null> {
  const { width = 0, height = 0 } = await probeVideoStream(top);
  const topHeight = width > 0 ? Math.round((WIDTH * height) / width / 2) * 2 : HEIGHT;
  const rest = HEIGHT - topHeight;
  if (rest < MIN_BELOW) return null;
  await runFfmpeg([
    "-y", "-i", top, "-i", below, "-filter_complex",
    `[0:v]scale=${WIDTH}:${topHeight},setsar=1,format=rgb24[a];` +
    `[1:v]scale=${WIDTH}:${rest}:force_original_aspect_ratio=increase,crop=${WIDTH}:${rest}:(iw-ow)/2:0,setsar=1,format=rgb24[b];[a][b]vstack`,
    "-frames:v", "1", out,
  ], { outputPath: out });
  return out;
}
