import type { GeneratedShort, PipelineConfig } from "../../types.js";
import { appendAffiliateBlock } from "../affiliate-links.js";
import type { Quiz } from "../quiz/quiz.domain.js";
import { buildYoutubeMetadata } from "../quiz/quiz-pipeline-helpers.js";
import { getVideoDuration } from "../video-processor.js";
import { buildEngagementComment, buildQuizEngagementComment } from "../youtube-comment.service.js";
import { submitForApproval } from "./approval-submit.js";
import { needsApproval } from "./approval-types.js";
import { recordChannelActivity } from "./channel-activity.js";

type CutMetadata = { title: string; description: string; tags: string[]; pinnedComment?: string };

/** A cut of a channel set to manual approval: same metadata as the automatic path, decided by the owner. */
export async function submitCutForApproval(
  short: GeneratedShort,
  meta: CutMetadata,
  sourceUrl: string,
  config: PipelineConfig,
): Promise<void> {
  const run = config.managedRun;
  await submitForApproval({
    channelId: run?.channelId ?? "global",
    channelName: run?.channelName,
    flow: "cuts",
    videoPath: short.outputPath,
    durationSec: short.clip.duration,
    title: meta.title,
    description: appendAffiliateBlock(meta.description, run?.affiliateLinks, sourceUrl, run?.focusLabels),
    tags: meta.tags,
    commentText: buildEngagementComment(sourceUrl, run?.focusLabels, meta.pinnedComment, { links: run?.affiliateLinks, seed: sourceUrl }),
  }, config);
}

/** True when the channel is manual: the quiz is now waiting for the owner and must not be published here. */
export async function holdQuizForApproval(quiz: Quiz, videoPath: string, jobId: string, config: PipelineConfig): Promise<boolean> {
  const run = config.managedRun;
  if (run) await recordChannelActivity(run.channelId);
  if (!run || !needsApproval(run.approvalMode, "automatic")) return false;
  const meta = buildYoutubeMetadata(quiz, config.watermarkText || "@akitemquiz");
  await submitForApproval({
    channelId: run.channelId,
    channelName: run.channelName,
    flow: "quiz",
    videoPath,
    durationSec: await getVideoDuration(videoPath),
    title: meta.title,
    description: appendAffiliateBlock(meta.description, run.affiliateLinks, jobId),
    tags: meta.tags,
    commentText: buildQuizEngagementComment(quiz, { links: run.affiliateLinks, seed: jobId }),
  }, config);
  return true;
}
