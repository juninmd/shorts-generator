import fs from "node:fs";
import path from "node:path";
import { runFfmpeg } from "../ffmpeg-run.js";
import type { GeneratedVideo } from "./approval-types.js";

/** Bots may send files up to 50 MB; stay below it so multipart overhead never tips the request over. */
export const TELEGRAM_MAX_BYTES = 48 * 1024 * 1024;

/** Everything here is kept until someone decides, so the output cleaner must skip this folder. */
export const approvalsDir = (outputDir: string): string => path.join(outputDir, "approvals");

/** Moves the video out of the generator's folder, and makes a light copy when Telegram would refuse it. */
export async function keepForApproval(
  id: string,
  video: GeneratedVideo,
  outputDir: string,
  maxBytes = TELEGRAM_MAX_BYTES,
): Promise<GeneratedVideo> {
  const dir = approvalsDir(outputDir);
  fs.mkdirSync(dir, { recursive: true });
  const kept = path.join(dir, `${id}.mp4`);
  fs.renameSync(video.videoPath, kept);
  if (fs.statSync(kept).size <= maxBytes) return { ...video, videoPath: kept };
  const previewPath = path.join(dir, `${id}.preview.mp4`);
  // 2.5 Mb/s keeps two minutes under 40 MB, whatever the source looks like.
  await runFfmpeg([
    "-y", "-i", kept, "-vf", "scale=720:-2", "-c:v", "libx264", "-preset", "veryfast",
    "-b:v", "2500k", "-maxrate", "2500k", "-bufsize", "5000k", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", previewPath,
  ], { outputPath: previewPath });
  return { ...video, videoPath: kept, previewPath };
}

export function discardFiles(video: GeneratedVideo): void {
  for (const file of [video.videoPath, video.previewPath]) if (file) fs.rmSync(file, { force: true });
}
