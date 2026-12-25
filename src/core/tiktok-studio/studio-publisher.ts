import type { Page } from "puppeteer-core";
import { fillCaption } from "./studio-caption.js";
import { judge, newNotices, readNotices } from "./studio-verdict.js";

export const UPLOAD_URL = "https://www.tiktok.com/tiktokstudio/upload";

const UPLOAD_BUTTON = "button.upload-stage-btn";
const UPLOAD_DONE = "div.info-progress.success";
const POST_BUTTON = 'button[data-e2e="post_video_button"]:not([disabled]):not([aria-disabled="true"])';

/** In ms. No wait is endless: one stuck upload must not stop the batch. */
export const TIMEOUTS = {
  page: 60_000,
  fileChooser: 30_000,
  upload: 15 * 60_000,
  confirmation: 2 * 60_000,
  poll: 500,
};

/** Every following video would fail the same way. */
export class SessionExpiredError extends Error {}

/** Publish was clicked but nothing confirmed it: the video may be live, so it is never resent unchecked. */
export class UnconfirmedPublishError extends Error {}

export interface PublishOptions {
  uploadUrl?: string;
  /** Without a caption TikTok keeps the one it suggests (the file name). */
  caption?: string;
  /** Runs right before the click, so the caller can record that the video may go live. */
  aboutToPublish: () => Promise<void>;
}

async function waitForConfirmation(page: Page, uploadUrl: string, before: string): Promise<void> {
  const deadline = Date.now() + TIMEOUTS.confirmation;
  while (Date.now() < deadline) {
    // A navigation mid-read breaks evaluate; the next round reads the new page.
    const notices = await page.evaluate(readNotices).catch(() => "");
    const verdict = judge(uploadUrl, page.url(), newNotices(before, notices));
    if (verdict?.done) return;
    if (verdict) throw new UnconfirmedPublishError(`o TikTok avisou: "${verdict.message}"`);
    await new Promise((resolve) => setTimeout(resolve, TIMEOUTS.poll));
  }
  throw new UnconfirmedPublishError(`sem confirmação em ${Math.round(TIMEOUTS.confirmation / 1000)} s após publicar`);
}

/** Uploads and publishes one video; returns only after TikTok confirms it. */
export async function publishVideo(
  page: Page,
  videoPath: string,
  { uploadUrl = UPLOAD_URL, caption, aboutToPublish }: PublishOptions,
): Promise<void> {
  await page.goto(uploadUrl, { waitUntil: "domcontentloaded", timeout: TIMEOUTS.page });
  if (/\/login\b/.test(new URL(page.url()).pathname)) {
    throw new SessionExpiredError("sessão expirada: faça login de novo e atualize o cookies.json");
  }

  // Waiting for the element, not for an idle network, avoids hanging on analytics requests.
  await page.waitForSelector(UPLOAD_BUTTON, { visible: true, timeout: TIMEOUTS.page });
  const [fileChooser] = await Promise.all([
    page.waitForFileChooser({ timeout: TIMEOUTS.fileChooser }),
    page.click(UPLOAD_BUTTON),
  ]);
  await fileChooser.accept([videoPath]);

  await page.waitForSelector(UPLOAD_DONE, { visible: true, timeout: TIMEOUTS.upload });
  if (caption) await fillCaption(page, caption, TIMEOUTS.page);
  // Clicking the button while it is still disabled neither publishes nor fails.
  await page.waitForSelector(POST_BUTTON, { visible: true, timeout: TIMEOUTS.page });
  const before = await page.evaluate(readNotices).catch(() => "");
  await aboutToPublish();
  try {
    await page.click(POST_BUTTON);
  } catch (error) {
    // The click may have landed before the error (e.g. the page navigated halfway).
    throw new UnconfirmedPublishError(`erro ao clicar em publicar: ${(error as Error).message}`);
  }
  await waitForConfirmation(page, uploadUrl, before);
}
