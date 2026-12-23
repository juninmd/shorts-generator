import { describe, it, expect, vi } from "vitest";
import { isPermanentError, withRetry } from "../../src/core/retry-backoff.js";

vi.mock("../../src/core/logger.js", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

const err = (message: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(message), extra);

describe("isPermanentError", () => {
  it.each([
    ["grammY 400", err("(400: Bad Request: can't parse entities)", { error_code: 400 })],
    ["gaxios 401", err("Invalid Credentials", { status: 401 })],
    ["gaxios 403 quotaExceeded", err("exceeded your quota", { status: 403, errors: [{ reason: "quotaExceeded" }] })],
    ["403 commentsDisabled in response data", err("disabled comments", { response: { status: 403, data: { error: { errors: [{ reason: "commentsDisabled" }] } } } })],
    ["statusCode 404", err("Not Found", { statusCode: 404 })],
    ["numeric-string code 400", err("Bad Request", { code: "400" })],
    ["text HTTP 403 quotaExceeded", err("HTTP 403 quotaExceeded")],
    ["text status code: 403", err("Request failed with status code: 403")],
    ["text 403 Forbidden", err("403 Forbidden")],
    ["text invalid_grant", err("invalid_grant: Token has been expired or revoked.")],
    ["text Unauthorized", err("Unauthorized")],
  ])("is permanent: %s", (_label, error) => {
    expect(isPermanentError(error)).toBe(true);
  });

  it.each([
    ["403 KB in a progress message", err("downloaded 403 KB of 900 KB")],
    ["1403 inside a number", err("download stalled at 1403 KB")],
    ["the word quota alone", err("disk quota check timed out")],
    ["low-quota", err("low-quota preset unavailable")],
    ["403 userRateLimitExceeded", err("User Rate Limit Exceeded", { status: 403, errors: [{ reason: "userRateLimitExceeded" }] })],
    ["403 rateLimitExceeded in response data", err("Rate Limit", { response: { status: 403, data: { error: { errors: [{ reason: "rateLimitExceeded" }] } } } })],
    ["408", err("Request Timeout", { status: 408 })],
    ["425", err("Too Early", { status: 425 })],
    ["grammY 429", err("(429: Too Many Requests: retry after 5)", { error_code: 429 })],
    ["503", err("Backend Error", { status: 503 })],
    ["3xx", err("Not Modified", { status: 304 })],
    ["ECONNRESET code", err("socket hang up", { code: "ECONNRESET" })],
    ["out-of-range numeric code", err("weird", { code: 1 })],
    ["errors entry without reason", err("Server Error", { status: 500, errors: [null, {}] })],
    ["non-Error value", "string error"],
  ])("is transient: %s", (_label, error) => {
    expect(isPermanentError(error)).toBe(false);
  });

  it("treats a 4xx whose errors have no reason as permanent", () => {
    expect(isPermanentError(err("Bad Request", { status: 400, errors: [null, {}] }))).toBe(true);
  });
});

describe("withRetry uses the classification", () => {
  it("retries 'download stalled at 1403 KB' three times", async () => {
    let calls = 0;
    await withRetry(async () => { calls++; throw err("download stalled at 1403 KB"); }, { baseDelayMs: 1 }).catch(() => {});
    expect(calls).toBe(3);
  });

  it("stops at once on a structured 403 quotaExceeded", async () => {
    const fn = vi.fn().mockRejectedValue(err("quota", { status: 403, errors: [{ reason: "quotaExceeded" }] }));
    await expect(withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })).rejects.toThrow("quota");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries a 503 and ECONNRESET until success", async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(err("Backend Error", { status: 503 }))
      .mockRejectedValueOnce(err("socket hang up", { code: "ECONNRESET" }))
      .mockResolvedValue("ok");
    await expect(withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });
});
