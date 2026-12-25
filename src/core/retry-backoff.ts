import { logger } from "./logger.js";

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  /** Return false to skip retry and rethrow immediately. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  logMessage?: string;
}

type ErrorLike = {
  status?: unknown; statusCode?: unknown; code?: unknown; error_code?: unknown;
  response?: { status?: unknown; data?: { error?: { errors?: unknown } } };
  errors?: unknown;
};

// 408/425/429 and 5xx are worth another try; any other 4xx will fail the same way again.
const TRANSIENT_STATUSES = new Set([408, 425, 429]);
// YouTube answers some rate limits with 403; those clear up, unlike quotaExceeded or forbidden.
const TRANSIENT_REASONS = new Set(["ratelimitexceeded", "userratelimitexceeded", "backenderror"]);
// Only for errors that carry no status: whole words, and 403 only next to "HTTP"/"status" or as "403 Forbidden".
const PERMANENT_TEXT = /\b(?:quotaexceeded|unauthorized|invalid_grant)\b|\b(?:https?|status(?:\s*code)?)\D{0,3}403\b|\b403\s+forbidden\b/i;

function toStatus(value: unknown): number | undefined {
  const n = typeof value === "string" && /^\d{3}$/.test(value) ? Number(value) : value;
  return typeof n === "number" && n >= 100 && n <= 599 ? n : undefined;
}

/** HTTP status from googleapis/gaxios (status, response.status, numeric code), grammY (error_code) or fetch-style errors. */
function httpStatus(e: ErrorLike): number | undefined {
  return toStatus(e.status) ?? toStatus(e.statusCode) ?? toStatus(e.response?.status) ?? toStatus(e.error_code) ?? toStatus(e.code);
}

function errorReasons(e: ErrorLike): string[] {
  const list = [e.errors, e.response?.data?.error?.errors].find(Array.isArray) as unknown[] | undefined;
  return (list ?? []).map((item) => String((item as { reason?: unknown })?.reason ?? "").toLowerCase());
}

/** True when retrying cannot help: a client error (bad request, auth, quota, not found) rather than a blip. */
export function isPermanentError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const e = error as ErrorLike;
  const status = httpStatus(e);
  if (status !== undefined) {
    if (status < 400 || status >= 500 || TRANSIENT_STATUSES.has(status)) return false;
    return !errorReasons(e).some((reason) => TRANSIENT_REASONS.has(reason));
  }
  return PERMANENT_TEXT.test(String(error.message ?? ""));
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { maxAttempts = 3, baseDelayMs = 2000, shouldRetry, logMessage = "Operation failed, retrying..." } = options;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const canRetry = shouldRetry ? shouldRetry(error, attempt) : !isPermanentError(error);
      if (!canRetry) throw error;
      if (attempt === maxAttempts) throw error;
      const delay = baseDelayMs * Math.pow(2, attempt - 1);
      logger.warn({ attempt, maxAttempts, delayMs: delay }, logMessage);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
