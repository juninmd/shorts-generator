import fs from "node:fs";
import path from "node:path";
import { runFfmpeg } from "../ffmpeg-run.js";
import type { GeneratedVideo } from "./approval-types.js";

/** Bots may send files up to 50 MB; stay below it so multipart overhead never tips the request over. */
export const TELEGRAM_MAX_BYTES = 48 * 1024 * 1024;
const AUDIO_KBPS = 128;
const MAX_VIDEO_KBPS = 2500;

/** Everything here is kept until someone decides, so the output cleaner must skip this folder. */
export const approvalsDir = (outputDir: string): string => path.join(outputDir, "approvals");

const previewPathOf = (videoPath: string): string => videoPath.replace(/\.mp4$/, ".preview.mp4");

/** Moves the video out of the generator's folder, which the output cleaner empties. */
export function keepForApproval(id: string, video: GeneratedVideo, outputDir: string): GeneratedVideo {
  const dir = approvalsDir(outputDir);
  fs.mkdirSync(dir, { recursive: true });
  const kept = path.join(dir, `${id}.mp4`);
  fs.renameSync(video.videoPath, kept);
  return { ...video, videoPath: kept };
}

/** Video bitrate that keeps the whole preview at 90% of Telegram's limit, however long it is. */
export const previewKbps = (durationSec: number): number =>
  Math.min(MAX_VIDEO_KBPS, Math.floor((TELEGRAM_MAX_BYTES * 0.9 * 8) / 1000 / durationSec) - AUDIO_KBPS);

/** The file to show in Telegram: the video itself, or a light copy when Telegram would refuse it. */
export async function fileForTelegram(video: GeneratedVideo): Promise<string> {
  if (fs.statSync(video.videoPath).size <= TELEGRAM_MAX_BYTES) return video.videoPath;
  const preview = previewPathOf(video.videoPath);
  const rate = `${previewKbps(video.durationSec)}k`;
  await runFfmpeg([
    "-y", "-i", video.videoPath, "-vf", "scale=720:-2", "-c:v", "libx264", "-preset", "veryfast",
    "-b:v", rate, "-maxrate", rate, "-bufsize", rate, "-c:a", "aac", "-b:a", `${AUDIO_KBPS}k`, "-movflags", "+faststart", preview,
  ], { outputPath: preview });
  return preview;
}

export function discardFiles(video: GeneratedVideo): void {
  for (const file of [video.videoPath, previewPathOf(video.videoPath)]) fs.rmSync(file, { force: true });
}
