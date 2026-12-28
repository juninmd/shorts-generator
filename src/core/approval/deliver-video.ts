import type { PipelineConfig } from "../../types.js";
import { logger } from "../logger.js";
import { UploadUnconfirmedError } from "../youtube-upload-error.js";
import { publishGenerated } from "./approval-publish.js";
import { submitForApproval } from "./approval-submit.js";
import { needsApproval, type GeneratedVideo } from "./approval-types.js";
import { recordChannelActivity } from "./channel-activity.js";

export interface Delivery {
  readonly outcome: "published" | "waiting";
  readonly reference: string;
}

/**
 * Last step of every generated video: publish it, or hand it to the owner. A video with warnings
 * (for instance without a voice) always goes to the owner, even on an automatic channel.
 */
export async function deliverVideo(video: GeneratedVideo, config: PipelineConfig, idleAfterHours?: number): Promise<Delivery> {
  await recordChannelActivity(video.channelId, idleAfterHours);
  const warnings = video.warnings ?? [];
  if (!needsApproval(config.managedRun?.approvalMode, "generated") && warnings.length === 0) {
    try {
      return { outcome: "published", reference: await publishGenerated(video, config) };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error({ channelId: video.channelId, reason }, "Automatic publish failed; asking the owner");
      video = { ...video, warnings: [`Publicação automática falhou: ${reason}`], unconfirmed: error instanceof UploadUnconfirmedError };
    }
  }
  return { outcome: "waiting", reference: (await submitForApproval(video, config)).id };
}
