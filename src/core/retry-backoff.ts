import { logger } from "./logger.js";

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  /** Return false to skip retry and rethrow immediately. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  logMessage?: string;
}

// Whole-token matches: a substring "403" would also hit URLs such as ".../4030.mp4".
const QUOTA_OR_AUTH_PATTERN = /\b(quotaexceeded|quota|unauthorized|403)\b/i;

function isQuotaOrAuthError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return QUOTA_OR_AUTH_PATTERN.test(String(error.message ?? ""));
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { maxAttempts = 3, baseDelayMs = 2000, shouldRetry, logMessage = "Operation failed, retrying..." } = options;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const canRetry = shouldRetry ? shouldRetry(error, attempt) : !isQuotaOrAuthError(error);
      if (!canRetry) throw error;
      if (attempt === maxAttempts) throw error;
      const delay = baseDelayMs * Math.pow(2, attempt - 1);
      logger.warn({ attempt, maxAttempts, delayMs: delay }, logMessage);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
