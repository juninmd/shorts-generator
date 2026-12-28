import type { PipelineConfig, PipelineProgress, PipelineResult, VideoInfo, GeneratedShort } from "../types.js";
import { downloadAudioOnly, downloadVideoSection, cleanupVideo } from "./youtube.js";
import { transcribeVideo } from "./transcriber.js";
import { analyzeVideo, withTranscriptCache } from "./video-analysis.js";
import { applyBrandVocabulary, loadBrandVocabulary } from "./brand-vocabulary.js";
import { processClip, getFileStartTime } from "./video-processor.js";
import { sendToTelegram, sendSummary } from "./telegram.js";
import { appendAffiliateBlock } from "./affiliate-links.js";
import { generateYoutubeMetadata, uploadToYouTube, addCommentToVideo, buildEngagementComment, extractYouTubeVideoId } from "./youtube.service.js";
import { isDailyLimitReachedAsync, incrementDailyUploadCountAsync } from "./state.js";
import { logger } from "./logger.js";
import { enqueueYoutubeUpload } from "./queue.js";
import { enqueueSocialPosts } from "./social-queue.js";
import { needsApproval } from "./approval/approval-types.js";
import { submitCutForApproval } from "./approval/submit-automatic.js";
import { recordChannelActivity } from "./approval/channel-activity.js";
import { throwIfAborted } from "./run-context.js";
import pLimit from "p-limit";

export type ProgressCallback = (progress: PipelineProgress) => void;

export async function processVideo(
  video: VideoInfo,
  config: PipelineConfig,
  onProgress?: ProgressCallback,
  maxShorts?: number,
): Promise<PipelineResult> {
  const startTime = Date.now();
  const errors: string[] = [];
  const shorts: GeneratedShort[] = [];
  const emitProgress = (stage: PipelineProgress["stage"], message: string, progress = 0, currentShort?: number, totalShorts?: number) => {
    onProgress?.({ stage, videoId: video.id, videoTitle: video.title, currentShort, totalShorts, message, progress });
  };
  try {
    emitProgress("downloading", `Baixando áudio: ${video.title}`, 0);
    const downloadedAudio = await downloadAudioOnly(video, config);
    let lastProgress = 20;
    emitProgress("transcribing", "Transcrevendo com Whisper...", lastProgress);
    const transcript = applyBrandVocabulary(await withTranscriptCache(video.id, config, () => transcribeVideo(downloadedAudio, {
      ...config,
      onProgress: (percent: number) => {
        const mapped = 20 + (percent / 100) * 20;
        if (mapped - lastProgress >= 1 || percent === 100) {
          lastProgress = mapped;
          emitProgress("transcribing", `Transcrevendo com Whisper... (${percent.toFixed(1)}%)`, mapped);
        }
      },
    })), loadBrandVocabulary());
    emitProgress("analyzing", "Analisando momentos virais...", 40);
    const clips = await analyzeVideo(video, transcript, downloadedAudio.filePath, config, maxShorts);
    if (clips.length === 0) {
      logger.warn({ videoId: video.id, videoTitle: video.title }, "Transcrição analisada, mas a IA considerou que não há trechos interessantes ou relevantes. Pulando vídeo.");
      if (!config.keepTempFiles) cleanupVideo(video.id, config);
      return { videoId: video.id, videoTitle: video.title, channelName: video.channelName, shorts: [], errors: [], processingTimeMs: Date.now() - startTime };
    }
    const totalClips = clips.length;
    emitProgress("cutting", `Gerando ${totalClips} shorts...`, 50, 0, totalClips);
    const limit = pLimit(Math.max(1, config.clipConcurrency ?? 2));
    await Promise.all(
      clips.map((clip, index) =>
        limit(async () => {
          try {
            throwIfAborted();
            emitProgress("cutting", `Baixando trecho ${index + 1}/${totalClips}`, 50 + ((index + 1) / totalClips) * 15, index + 1, totalClips);
            const sectionPath = await downloadVideoSection(video, clip.startTime, clip.endTime, config);
            const downloadedSection = { ...downloadedAudio, filePath: sectionPath };
            const sectionStartTime = await getFileStartTime(sectionPath);
            const expectedSectionStart = Math.max(0, clip.startTime - 2);
            const timestampsPreserved = Math.abs(sectionStartTime - expectedSectionStart) <= 10;
            const seekOffset = timestampsPreserved ? clip.startTime : Math.max(0, clip.startTime - expectedSectionStart);
            const sectionClip = { ...clip, startTime: seekOffset, endTime: seekOffset + clip.duration };
            logger.debug({ clipId: clip.id, sectionStartTime, expectedSectionStart, timestampsPreserved, seekOffset }, "Section seek offset");
            emitProgress("cutting", `Processando corte ${index + 1}/${totalClips}`, 65 + ((index + 1) / totalClips) * 15, index + 1, totalClips);
            const short = await processClip(downloadedSection, sectionClip, config);
            shorts.push(short);
          } catch (err) {
            errors.push(`Erro no corte ${clip.id}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }),
      ),
    );
    emitProgress("uploading", "Enviando resultados...", 85);
    if (shorts.length > 0 && config.managedRun) await recordChannelActivity(config.managedRun.channelId);
    const youtubeEnabled = process.env.ENABLE_YOUTUBE === "true";
    const deferUploads = process.env.DEFER_UPLOADS === "true";
    for (const short of shorts) {
      let sendStage = "metadata";
      try {
        sendStage = "metadata";
        const youtubeMeta = await generateYoutubeMetadata(short, config);
        if (needsApproval(config.managedRun?.approvalMode, "automatic")) {
          sendStage = "approval";
          await submitCutForApproval(short, youtubeMeta, video.url, config);
          continue;
        }
        let youtubeUrl: string | undefined;
        if (youtubeEnabled) {
          sendStage = "youtube_upload_or_queue";
          const channelId = config.managedRun?.channelId || "global";
          const commentText = buildEngagementComment(video.url, config.managedRun?.focusLabels, youtubeMeta.pinnedComment, { links: config.managedRun?.affiliateLinks, seed: video.url });
          const description = appendAffiliateBlock(youtubeMeta.description, config.managedRun?.affiliateLinks, video.url, config.managedRun?.focusLabels);
          let uploaded = false;
          if (deferUploads) {
            logger.info({ clipId: short.id, channelId }, "🌙 DEFER_UPLOADS ativo — enfileirando no PVC para publicação diurna em vez de subir agora");
          } else if (await isDailyLimitReachedAsync(config.dailyUploadLimit, channelId)) {
            logger.warn({ limit: config.dailyUploadLimit, channelId }, "⚠️ Limite diário de uploads do YouTube atingido — enviando para a fila");
          } else {
            youtubeUrl = await uploadToYouTube(short.outputPath, youtubeMeta.title, description, config, youtubeMeta.tags) ?? undefined;
            if (!youtubeUrl) {
              logger.warn({ clipId: short.id }, "YouTube upload failed, queueing for retry");
            } else {
              uploaded = true;
              await incrementDailyUploadCountAsync(channelId);
              const videoId = extractYouTubeVideoId(youtubeUrl);
              if (videoId) await addCommentToVideo(videoId, commentText, config);
            }
          }
          if (!uploaded) {
            await enqueueYoutubeUpload(short, youtubeMeta.title, description, config, youtubeMeta.tags, commentText);
          }
        }
        await enqueueSocialPosts(short, youtubeMeta, config).catch((err) => logger.warn({ clipId: short.id, error: err instanceof Error ? err.message : String(err) }, "Falha ao enfileirar posts sociais"));
        sendStage = "telegram";
        const pendingRateLimit = youtubeEnabled && !youtubeUrl;
        const msgId = await sendToTelegram(short, config, youtubeUrl, pendingRateLimit);
        if (msgId) short.telegramMessageId = msgId;
      } catch (err) {
        logger.error({ error: err, clipId: short.id, stage: sendStage, runId: config.managedRun?.runId, channelId: config.managedRun?.channelId }, "Failed to send generated short");
        errors.push(`Erro no envio de ${short.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    await sendSummary(video.title, video.channelName, shorts.length, errors, config);
    if (!config.keepTempFiles) cleanupVideo(video.id, config);
    emitProgress("done", "Concluído", 100);
  } catch (err) {
    logger.error({ videoId: video.id, error: err }, "Fatal video error");
    errors.push(String(err));
    if (!config.keepTempFiles) cleanupVideo(video.id, config);
    await sendSummary(video.title, video.channelName, shorts.length, errors, config);
  }
  return { videoId: video.id, videoTitle: video.title, channelName: video.channelName, shorts, errors, processingTimeMs: Date.now() - startTime };
}
