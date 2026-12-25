import { describe, it, expect, vi, afterEach } from "vitest";
import {
  classifyYtDlpError,
  describeYtDlpError,
  withYtDlpRetry,
  ytDlpRetryConfig,
} from "../../src/core/youtube-ytdlp-retry.js";

function errorWithStderr(message: string, stderr: string): Error {
  const error = new Error(message);
  (error as Error & { stderr: string }).stderr = stderr;
  return error;
}

afterEach(() => {
  delete process.env.YTDLP_RETRY_MAX_ATTEMPTS;
  delete process.env.YTDLP_RETRY_BASE_DELAY_MS;
  delete process.env.YTDLP_RETRY_MAX_DELAY_MS;
});

describe("ytDlpRetryConfig", () => {
  it("uses bounded defaults and reads overrides from env", () => {
    expect(ytDlpRetryConfig({})).toEqual({ maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000 });
    expect(
      ytDlpRetryConfig({
        YTDLP_RETRY_MAX_ATTEMPTS: "5",
        YTDLP_RETRY_BASE_DELAY_MS: "250",
        YTDLP_RETRY_MAX_DELAY_MS: "5000",
      }),
    ).toEqual({ maxAttempts: 5, baseDelayMs: 250, maxDelayMs: 5000 });
    expect(
      ytDlpRetryConfig({
        YTDLP_RETRY_MAX_ATTEMPTS: "99",
        YTDLP_RETRY_BASE_DELAY_MS: "-10",
        YTDLP_RETRY_MAX_DELAY_MS: "999999",
      }),
    ).toEqual({ maxAttempts: 10, baseDelayMs: 0, maxDelayMs: 300_000 });
  });

  it("falls back for invalid or empty env values", () => {
    expect(
      ytDlpRetryConfig({
        YTDLP_RETRY_MAX_ATTEMPTS: "",
        YTDLP_RETRY_BASE_DELAY_MS: "abc",
        YTDLP_RETRY_MAX_DELAY_MS: "1.5",
      }),
    ).toEqual({ maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000 });
  });

  it("reads process.env by default", () => {
    process.env.YTDLP_RETRY_MAX_ATTEMPTS = "4";
    expect(ytDlpRetryConfig().maxAttempts).toBe(4);
  });
});

describe("describeYtDlpError", () => {
  it("extracts message and stderr from errors", () => {
    expect(describeYtDlpError(errorWithStderr("failed", "ERROR: 403"))).toEqual({
      message: "failed",
      stderr: "ERROR: 403",
    });
    expect(describeYtDlpError(new Error("plain"))).toEqual({ message: "plain", stderr: "" });
  });

  it("handles non-Error values and non-string stderr safely", () => {
    expect(describeYtDlpError("plain failure")).toEqual({ message: "plain failure", stderr: "" });
    expect(describeYtDlpError(null)).toEqual({ message: "null", stderr: "" });
    expect(describeYtDlpError({ stderr: 42 })).toEqual({ message: "[object Object]", stderr: "" });
  });
});

describe("classifyYtDlpError", () => {
  it("classifies bot-check failures as retryable", () => {
    expect(classifyYtDlpError(errorWithStderr("ERROR", "Sign in to confirm you're not a bot."))).toEqual({
      retryable: true,
      reason: "bot-check",
    });
    expect(classifyYtDlpError(errorWithStderr("ERROR", "Sign in to confirm you’re not a bot."))).toEqual({
      retryable: true,
      reason: "bot-check",
    });
  });

  it("classifies HTTP 429 and 403 as retryable", () => {
    expect(classifyYtDlpError(new Error("HTTP Error 429: Too Many Requests"))).toEqual({
      retryable: true,
      reason: "http-429",
    });
    expect(classifyYtDlpError(errorWithStderr("ERROR", "HTTP Error 403: Forbidden"))).toEqual({
      retryable: true,
      reason: "http-403",
    });
    expect(classifyYtDlpError(new Error("403: forbidden"))).toEqual({
      retryable: true,
      reason: "http-403",
    });
  });

  it("does not retry permanent failures", () => {
    expect(classifyYtDlpError(new Error("ERROR: Unsupported URL"))).toEqual({
      retryable: false,
      reason: "permanent",
    });
    expect(classifyYtDlpError(new Error("Sign in to confirm your age"))).toEqual({
      retryable: false,
      reason: "permanent",
    });
    expect(classifyYtDlpError(new Error("Requested format is not available"))).toEqual({
      retryable: false,
      reason: "permanent",
    });
  });
});

describe("withYtDlpRetry", () => {
  it("retries transient failures with exponential backoff and jitter", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const onRetry = vi.fn();
    const attempts: number[] = [];

    const result = await withYtDlpRetry(
      async (attempt) => {
        attempts.push(attempt);
        if (attempt < 3) throw errorWithStderr("failed", "HTTP Error 403: Forbidden");
        return "ok";
      },
      {
        maxAttempts: 4,
        baseDelayMs: 1000,
        maxDelayMs: 10_000,
        sleep,
        random: () => 0.5,
        onRetry,
      },
    );

    expect(result).toBe("ok");
    expect(attempts).toEqual([1, 2, 3]);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([750, 1500]);
    expect(onRetry).toHaveBeenNthCalledWith(1, {
      attempt: 1,
      maxAttempts: 4,
      delayMs: 750,
      reason: "http-403",
    });
    expect(onRetry).toHaveBeenNthCalledWith(2, {
      attempt: 2,
      maxAttempts: 4,
      delayMs: 1500,
      reason: "http-403",
    });
  });

  it("caps the delay at maxDelayMs", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    let calls = 0;

    await withYtDlpRetry(
      async (attempt) => {
        calls = attempt;
        if (attempt < 3) throw new Error("HTTP Error 429: Too Many Requests");
        return "ok";
      },
      { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 1200, sleep, random: () => 1 },
    );

    expect(calls).toBe(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1000, 1200]);
  });

  it("stops after maxAttempts and rethrows the last transient error", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    let calls = 0;

    await expect(
      withYtDlpRetry(
        async () => {
          calls += 1;
          throw errorWithStderr("failed", "Sign in to confirm you're not a bot.");
        },
        { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 5000, sleep, random: () => 0 },
      ),
    ).rejects.toThrow("failed");

    expect(calls).toBe(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000]);
  });

  it("does not retry permanent failures", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    let calls = 0;

    await expect(
      withYtDlpRetry(
        async () => {
          calls += 1;
          throw new Error("ERROR: Unsupported URL");
        },
        { maxAttempts: 3, sleep },
      ),
    ).rejects.toThrow("Unsupported URL");

    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("uses environment defaults and the real sleep when options are omitted", async () => {
    process.env.YTDLP_RETRY_MAX_ATTEMPTS = "2";
    process.env.YTDLP_RETRY_BASE_DELAY_MS = "0";
    let calls = 0;

    const result = await withYtDlpRetry(async () => {
      calls += 1;
      if (calls === 1) throw new Error("HTTP Error 429: Too Many Requests");
      return "recovered";
    });

    expect(result).toBe("recovered");
    expect(calls).toBe(2);
  });
});
