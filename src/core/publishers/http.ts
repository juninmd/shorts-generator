import fs from "node:fs";

const HTTP_TIMEOUT_MS = 30_000;

/** fetch + JSON with a readable error that includes the platform's response body. */
export async function requestJson<T = any>(label: string, url: string, init?: RequestInit): Promise<T> {
  // Bounded so one hung request cannot block the sequential queue worker forever.
  const response = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(HTTP_TIMEOUT_MS) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${label} failed (${response.status}): ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/**
 * The video as a disk-backed Blob. fetch sends it with a Content-Length taken from
 * the file size and reads it from disk while sending, instead of the whole file
 * sitting in memory first; unlike a one-shot stream, it can be read again.
 */
export const fileBlob = (filePath: string, type = "video/mp4"): Promise<Blob> => fs.openAsBlob(filePath, { type });

export const pollIntervalMs = (): number => Number.parseInt(process.env.PUBLISH_POLL_MS ?? "", 10) || 5000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Polls `check` until it reports "done" (resolve) or "failed" (reject); anything
 * else keeps waiting, up to PUBLISH_POLL_ATTEMPTS (default 60) tries.
 */
export async function pollUntilDone(
  label: string,
  check: () => Promise<"done" | "failed" | "pending">,
): Promise<void> {
  const attempts = Number.parseInt(process.env.PUBLISH_POLL_ATTEMPTS ?? "", 10) || 60;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const state = await check();
    if (state === "done") return;
    if (state === "failed") throw new Error(`${label} processing failed`);
    await sleep(pollIntervalMs());
  }
  throw new Error(`${label} timed out waiting for processing`);
}
