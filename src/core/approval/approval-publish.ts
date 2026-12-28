import type { PipelineConfig } from "../../types.js";
import { logger } from "../logger.js";
import { loadManagedConfig } from "../managed-config.js";
import { incrementDailyUploadCountAsync, isDailyLimitReachedAsync } from "../state.js";
import { addCommentToVideo, extractYouTubeVideoId } from "../youtube-comment.service.js";
import { uploadToYouTube } from "../youtube.service.js";
import { isLegacyFlow, type GeneratedVideo } from "./approval-types.js";

/** Uploads with the channel's own credentials, counts it against the daily limit and adds the comment. */
export async function publishGenerated(video: GeneratedVideo, config: PipelineConfig): Promise<string> {
  if (await isDailyLimitReachedAsync(config.dailyUploadLimit, video.channelId)) {
    throw new Error("limite diário de envios do canal atingido; tente de novo amanhã");
  }
  const url = await uploadToYouTube(video.videoPath, video.title, video.description, config, [...video.tags], {
    ...video.upload, ignoreEnableFlag: true, throwIfUnconfirmed: true,
  });
  if (!url) throw new Error("o YouTube recusou o envio ou a conta precisa ser autorizada de novo; nada foi publicado");
  // The video is public from here on: a failure below must not look like a failed upload, or it is sent twice.
  try {
    if (!isLegacyFlow(video.flow)) await incrementDailyUploadCountAsync(video.channelId);
    const videoId = extractYouTubeVideoId(url);
    if (videoId && video.commentText) await addCommentToVideo(videoId, video.commentText, config);
  } catch (error) {
    logger.error({ url, error: error instanceof Error ? error.message : String(error) }, "Published, but the follow-up failed");
  }
  return url;
}

export async function publishApprovedVideo(video: GeneratedVideo): Promise<string> {
  // A run without --managed-channel has no YouTube account to publish with.
  if (video.channelId === "global") throw new Error("este vídeo foi gerado sem canal; crie o canal no painel, autorize o YouTube e gere com --managed-channel");
  return publishGenerated(video, await loadManagedConfig(video.channelId));
}
