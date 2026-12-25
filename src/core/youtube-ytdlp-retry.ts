export interface YtDlpRetryConfig {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface YtDlpRetryInfo {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  reason: string;
}

export interface YtDlpRetryOptions extends Partial<YtDlpRetryConfig> {
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onRetry?: (info: YtDlpRetryInfo) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function intFromEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function ytDlpRetryConfig(env: NodeJS.ProcessEnv = process.env): YtDlpRetryConfig {
  return {
    maxAttempts: intFromEnv(env.YTDLP_RETRY_MAX_ATTEMPTS, 3, 1, 10),
    baseDelayMs: intFromEnv(env.YTDLP_RETRY_BASE_DELAY_MS, 1000, 0, 60_000),
    maxDelayMs: intFromEnv(env.YTDLP_RETRY_MAX_DELAY_MS, 30_000, 0, 300_000),
  };
}

export function describeYtDlpError(error: unknown): { message: string; stderr: string } {
  const message = error instanceof Error ? error.message : String(error);
  let stderr = "";
  if (error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string") {
    stderr = error.stderr;
  }
  return { message, stderr };
}

export function classifyYtDlpError(error: unknown): { retryable: boolean; reason: string } {
  const { message, stderr } = describeYtDlpError(error);
  const text = `${message}\n${stderr}`;
  if (/confirm[^\n]*not a bot|\bnot a bot\b/i.test(text)) return { retryable: true, reason: "bot-check" };
  if (/\b429\b|too many requests/i.test(text)) return { retryable: true, reason: "http-429" };
  if (/\b403\b|forbidden/i.test(text)) return { retryable: true, reason: "http-403" };
  return { retryable: false, reason: "permanent" };
}

/**
 * Retries yt-dlp calls only for transient failures (bot check, 429, 403),
 * with exponential backoff and jitter. Permanent errors fail on the first try.
 */
export async function withYtDlpRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: YtDlpRetryOptions = {},
): Promise<T> {
  const config = ytDlpRetryConfig();
  const maxAttempts = options.maxAttempts ?? config.maxAttempts;
  const baseDelayMs = options.baseDelayMs ?? config.baseDelayMs;
  const maxDelayMs = options.maxDelayMs ?? config.maxDelayMs;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      const { retryable, reason } = classifyYtDlpError(error);
      if (!retryable || attempt >= maxAttempts) throw error;
      const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const delayMs = Math.round(exponential * (0.5 + 0.5 * random()));
      options.onRetry?.({ attempt, maxAttempts, delayMs, reason });
      await sleep(delayMs);
    }
  }
}
