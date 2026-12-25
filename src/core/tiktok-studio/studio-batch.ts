import { saveFailures, saveUploaded, type StudioFiles } from "./studio-files.js";
import type { UploadPlan } from "./studio-plan.js";
import { SessionExpiredError, UnconfirmedPublishError } from "./studio-publisher.js";

/** Failures in a row that point to a general problem (new layout, network down), not to one video. */
export const MAX_CONSECUTIVE_FAILURES = 3;

export interface BatchResult {
  published: string[];
  failed: string[];
  /** Why it stopped before the end, if it did. */
  stopped?: string;
}

export type PublishOne = (video: string, caption: string | undefined, aboutToPublish: () => Promise<void>) => Promise<void>;

/** Publishes the planned videos in order. A failure is recorded and the batch goes on. */
export async function runBatch(
  { ready, uploaded, failures }: UploadPlan,
  files: StudioFiles,
  publish: PublishOne,
  pauseMs = 3000,
): Promise<BatchResult> {
  const result: BatchResult = { published: [], failed: [] };
  let streak = 0;
  const record = async (video: string, status: "failed" | "unconfirmed", reason: string) => {
    failures[video] = { status, reason, at: new Date().toISOString() };
    await saveFailures(files, failures);
  };
  for (const { video, caption } of ready) {
    try {
      // Written before the click: if the process dies before the confirmation, the video is not resent.
      await publish(video, caption, () => record(video, "unconfirmed", "interrompido antes da confirmação"));
    } catch (error) {
      if (error instanceof SessionExpiredError) return { ...result, stopped: error.message };
      const reason = error instanceof Error ? error.message : String(error);
      const status = error instanceof UnconfirmedPublishError ? "unconfirmed" : "failed";
      await record(video, status, reason);
      result.failed.push(video);
      console.error(`${status === "unconfirmed" ? "Sem confirmação" : "Falhou"}: ${video}: ${reason}`);
      if (++streak >= MAX_CONSECUTIVE_FAILURES) {
        return { ...result, stopped: `${streak} falhas seguidas; confira se o TikTok Studio mudou` };
      }
      continue;
    }
    streak = 0;
    // Saved before moving on: a Ctrl+C from here does not publish this video again.
    uploaded.add(video);
    await saveUploaded(files, uploaded);
    if (failures[video]) {
      delete failures[video];
      await saveFailures(files, failures);
    }
    result.published.push(video);
    console.log(`Publicado: ${video}`);
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return result;
}
