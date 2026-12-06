import { config as dotenvConfig } from "dotenv";
import path from "node:path";
import fs from "node:fs";
import type { PipelineConfig } from "../types.js";

dotenvConfig({ override: true });

export function requiredEnv(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export function optionalEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

// A non-numeric or out-of-range value falls back instead of leaking NaN into limits.
function intEnv(key: string, fallback: number, min: number): number {
  const raw = parseInt(optionalEnv(key, String(fallback)), 10);
  return Number.isInteger(raw) && raw >= min ? raw : fallback;
}

/** Empty or non-numeric env values fall back instead of becoming NaN; trailing text ("1h") is rejected, not truncated. */
function finiteFloatEnv(key: string, fallback: number): number {
  const raw = optionalEnv(key, "").trim();
  const value = Number(raw);
  return raw !== "" && Number.isFinite(value) ? value : fallback;
}

export function loadConfig(overrides?: Partial<PipelineConfig>): PipelineConfig {
  const outputDir = path.resolve(optionalEnv("OUTPUT_DIR", "./output"));
  const tempDir = path.resolve(path.join(outputDir, "temp"));

  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });

  const channelsRaw = optionalEnv("YOUTUBE_CHANNELS", "").replace(/^"(.*)"$/, '$1');
  const channels = channelsRaw
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const urlsRaw = optionalEnv("VIDEO_URLS", "");
  const specificUrls = urlsRaw
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);

  const maxVideoSizeMb = intEnv("MAX_VIDEO_SIZE_MB", 500, 1);
  const skipVideoSizeCheck = optionalEnv("SKIP_VIDEO_SIZE_CHECK", "false") === "true";
  const keepTempFiles = optionalEnv("KEEP_TEMP_FILES", "false") === "true";
  // Default lowered from 70: flooding uploads triggers YouTube's mass-produced
  // content suppression (channel-wide distribution collapse). Quality > volume.
  const dailyUploadLimit = intEnv("MAX_DAILY_UPLOADS", 4, 0);
  const maxVideoDurationMinutes = finiteFloatEnv("MAX_VIDEO_DURATION_MINUTES", Number.NaN);
  const maxVideoDurationSec = Number.isFinite(maxVideoDurationMinutes)
    ? maxVideoDurationMinutes * 60
    : finiteFloatEnv("MAX_VIDEO_DURATION_HOURS", 1) * 3600;
  const videoQuery = optionalEnv("VIDEO_QUERY", "") || undefined;
  const clipConcurrency = intEnv("CLIP_CONCURRENCY", 2, 1);

  const config: PipelineConfig = {
    channels,
    specificUrls,
    videoLimit: intEnv("VIDEO_LIMIT", 1, 1),
    maxCutsPerBlock: 10,
    minuteBlockSize: 20,
    maxShortDuration: Math.min(59, intEnv("MAX_SHORT_DURATION", 59, 1)),
    minShortDuration: intEnv("MIN_SHORT_DURATION", 15, 1),
    maxVideoSizeBytes: maxVideoSizeMb * 1024 * 1024,
    skipVideoSizeCheck,
    keepTempFiles,
    dailyUploadLimit,
    maxVideoDurationSec,
    videoQuery,
    minShortsPerVideo: intEnv("MIN_SHORTS_PER_VIDEO", 1, 0),
    // Two ffmpeg renders at once peak near 2 GB; 1 serializes them on small pods.
    clipConcurrency,
    minViralScore: finiteFloatEnv("MIN_VIRAL_SCORE", 7),
    videoGenre: optionalEnv("VIDEO_GENRE", "") || undefined,
    clipPrompt: optionalEnv("CLIP_PROMPT", "") || undefined,
    channelHandle: optionalEnv("CHANNEL_HANDLE", "") || undefined,
    targetShorts: Number(optionalEnv("TARGET_SHORTS", "0")) || undefined,
    fullVideoCount: Number(optionalEnv("FULL_VIDEO_COUNT", "0")) || undefined,
    outputDir,
    tempDir,
    aiModel: optionalEnv("AI_MODEL", "cloud/auto"),
    aiTimeoutMs: intEnv("AI_TIMEOUT_MS", 600000, 1),
    litellmApiKey: optionalEnv("LITELLM_KEY", optionalEnv("OPENAI_API_KEY", "")),
    litellmBaseUrl: optionalEnv("LITELLM_BASE_URL", optionalEnv("OPENAI_BASE_URL", "http://localhost:4000/v1")),
    whisperBaseUrl: optionalEnv("WHISPER_BASE_URL", ""),
    telegramBotToken: optionalEnv("TELEGRAM_BOT_TOKEN", ""),
    telegramChatId: optionalEnv("TELEGRAM_CHAT_ID", ""),
    verticalWidth: 1080,
    verticalHeight: 1920,
    youtubeCookiesBrowser: optionalEnv("YOUTUBE_COOKIES_BROWSER", ""),
    youtubeCookiesFile: optionalEnv("YOUTUBE_COOKIES_FILE", ""),
    youtubeCookiesBase64: optionalEnv("YOUTUBE_COOKIES_BASE64", ""),
    youtubeNoCookies: optionalEnv("YOUTUBE_NO_COOKIES", optionalEnv("NO_COOKIES", "false")) === "true",
    watermarkText: optionalEnv("WATERMARK_TEXT", "santidade católica"),
    videoEncoder: optionalEnv("VIDEO_ENCODER", "libx264"),
    serverPublicUrl: optionalEnv("SERVER_PUBLIC_URL", "") || undefined,
    ...overrides,
  };

  return config;
}

/**
 * Calculate minimum number of cuts allowed for a video based on its duration.
 */
export function getMinCuts(videoDurationSeconds: number): number {
  const durationMinutes = Math.floor(videoDurationSeconds / 60);
  // Rule: 1 cut every 5 minutes, minimum 1, maximum 5
  return Math.min(5, Math.max(1, Math.floor(durationMinutes / 5)));
}

/**
 * Calculate maximum number of cuts allowed for a video based on its duration.
 */
export function getMaxCuts(videoDurationSeconds: number): number {
  const durationMinutes = Math.floor(videoDurationSeconds / 60);
  const minCuts = getMinCuts(videoDurationSeconds);
  // Ceiling is configurable (MAX_CLIPS_PER_VIDEO) to scale output; defaults to 6.
  // Lowered from 20: dozens of near-duplicate clips from the same source video
  // feed YouTube's inauthentic-content detection and cannibalize each other.
  const ceiling = intEnv("MAX_CLIPS_PER_VIDEO", 6, 1);
  // Rule: 1 cut every 2 minutes, at least minCuts + 1, capped at ceiling
  return Math.min(ceiling, Math.max(minCuts + 1, Math.floor(durationMinutes / 2)));
}
