import type { YoutubeUploadJobData } from "../queue-client.js";
import { getOptionalPool, queryRows, type SqlClient } from "../control-plane-db.js";
import { getVideoDuration } from "../video-processor.js";
import type { ApprovalMode } from "../channel-domain.js";
import { submitForApproval } from "./approval-submit.js";
import { needsApproval } from "./approval-types.js";

/**
 * A queued upload carries the settings of the day it was made. When the channel became manual since,
 * the video goes to the owner instead. True = handed over, nothing may be uploaded here.
 */
export async function holdQueuedUpload(job: YoutubeUploadJobData, db: SqlClient | null = getOptionalPool()): Promise<boolean> {
  if (!db) return false;
  // Every column, because during a deploy this one may not exist yet.
  const [channel] = await queryRows<{ approval_mode?: ApprovalMode }>(db, "SELECT * FROM managed_channels WHERE id = $1", [job.channelId]);
  if (!needsApproval(channel?.approval_mode, "automatic")) return false;
  await submitForApproval({
    channelId: job.channelId,
    channelName: job.config.managedRun?.channelName,
    flow: "cuts",
    videoPath: job.videoPath,
    durationSec: await getVideoDuration(job.videoPath),
    title: job.title,
    description: job.description,
    tags: job.tags ?? [],
    commentText: job.commentText ?? "",
  }, job.config, db);
  return true;
}
