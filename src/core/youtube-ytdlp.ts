import type { ExecFileOptions } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import type { PipelineConfig } from "../types.js";
import { logger } from "./logger.js";
import { runBinary } from "./run-binary.js";
import { withYtDlpRetry } from "./youtube-ytdlp-retry.js";
export function getYtDlpBaseArgs(config?: PipelineConfig, tempCookieFile?: string): string[] {
  const browser = config?.youtubeCookiesBrowser || process.env.YOUTUBE_COOKIES_BROWSER;
  const file = tempCookieFile || config?.youtubeCookiesFile || process.env.YOUTUBE_COOKIES_FILE;
  const noCookies = config?.youtubeNoCookies || process.env.YOUTUBE_NO_COOKIES === "true" || process.env.NO_COOKIES === "true";
  const args: string[] = [
    "--extractor-args",
    `youtube:player_client=${process.env.YOUTUBE_PLAYER_CLIENT || "default"}`,
    "--js-runtimes",
    "bun",
  ];
  if (noCookies) {
    return args;
  }
  if (browser) {
    args.push("--cookies-from-browser", browser);
  } else if (file) {
    args.push("--cookies", file);
  }
  return args;
}
export async function withCookies<T>(
  config: PipelineConfig | undefined,
  fn: (cookiePath?: string) => Promise<T>
): Promise<T> {
  const noCookies = config?.youtubeNoCookies || process.env.YOUTUBE_NO_COOKIES === "true" || process.env.NO_COOKIES === "true";
  if (noCookies) {
    return fn(undefined);
  }
  const base64Cookies = config?.youtubeCookiesBase64 || process.env.YOUTUBE_COOKIES_BASE64;
  let tempCookiePath: string | undefined;
  if (base64Cookies) {
    const tempDir = config?.tempDir || path.join(process.cwd(), "output", "temp");
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    tempCookiePath = path.join(tempDir, `cookies-${crypto.randomBytes(4).toString("hex")}.txt`);
    const cookieBuffer = Buffer.from(base64Cookies, "base64");
    fs.writeFileSync(tempCookiePath, cookieBuffer, { mode: 0o600 });
    const stats = fs.statSync(tempCookiePath);
    logger.debug({ path: tempCookiePath, size: stats.size }, "Temporary cookie file created");
    if (stats.size < 10) {
      logger.warn({ size: stats.size }, "Cookie file is suspiciously small, check YOUTUBE_COOKIES_BASE64 helper");
    }
  }
  try {
    return await fn(tempCookiePath);
  } finally {
    if (tempCookiePath && fs.existsSync(tempCookiePath)) {
      try {
        fs.unlinkSync(tempCookiePath);
      } catch (err) {
        logger.warn({ err, path: tempCookiePath }, "Failed to delete temp cookie file");
      }
    }
  }
}
export async function execYtDlp(args: string[], options: ExecFileOptions = {}): Promise<{ stdout: string; stderr: string }> {
  try {
    const spawnEnv = {
      ...process.env,
      ...(options as { env?: NodeJS.ProcessEnv }).env,
      YTDLP_JS_EXECUTABLE: "bun",
    };
    return await withYtDlpRetry(
      () => runBinary("yt-dlp", args, { ...options, timeout: 0, env: spawnEnv, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }) as unknown as Promise<{
        stdout: string;
        stderr: string;
      }>,
      {
        onRetry: ({ attempt, maxAttempts, delayMs, reason }) => {
          logger.warn({ attempt, maxAttempts, delayMs, reason }, "yt-dlp failed transiently; retrying");
        },
      },
    );
  } catch (error: unknown) {
    const stderr = error instanceof Error && "stderr" in error ? String((error as NodeJS.ErrnoException & { stderr?: string }).stderr) : "";
    const safeArgs = args.map((arg, i) => {
      if (i > 0 && args[i - 1] === "--cookies") return "[REDACTED_COOKIE_PATH]";
      return arg;
    });
    const safeStderr = stderr.replace(/cookies-[a-f0-9]+\.txt/g, "[REDACTED_COOKIE_FILE]");
    const safeMessage = (error instanceof Error ? error.message : String(error)).replace(/cookies-[a-f0-9]+\.txt/g, "[REDACTED_COOKIE_FILE]");
    logger.error({
      args: safeArgs,
      stderr: safeStderr,
      message: safeMessage
    }, "yt-dlp execution failed");
    throw error;
  }
}
export function diagnoseAudioDownloadFailure(stderr: string): string {
  const lower = stderr.toLowerCase();
  if (lower.includes("403") || lower.includes("bot") || lower.includes("blocked")) {
    return "YOUTUBE_BLOCKED";
  }
  if (lower.includes("unable to download") && lower.includes("http")) {
    return "NETWORK_ERROR_DOWNLOAD";
  }
  if (lower.includes("sign in") || /\bage\b/.test(lower)) {
    return "YOUTUBE_AUTH_REQUIRED";
  }
  if (lower.includes("no formats found") || lower.includes("no video formats")) {
    return "NO_VIDEO_FORMATS";
  }
  if (lower.includes("ffmpeg") || lower.includes("post-processor")) {
    if (lower.includes("not found")) return "FFMPEG_NOT_INSTALLED";
    return "FFMPEG_CONVERSION_FAILED";
  }
  if (lower.includes("no space") || lower.includes("disk full")) {
    return "DISK_SPACE_FULL";
  }
  if (lower.includes("permission denied") || lower.includes("access denied")) {
    return "PERMISSION_ERROR";
  }
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return "TIMEOUT";
  }
  return "UNKNOWN_ERROR";
}

