
import { google } from "googleapis";
import fs from "node:fs";
import type { PipelineConfig, YouTubeAuthConfig } from "../types.js";
import { logger } from "./logger.js";
import { withRetry } from "./retry-backoff.js";
import { isDailyLimitReachedAsync, setDailyLimitReachedAsync } from "./state.js";
import { notifyYoutubePublished, notifyYoutubeRateLimited } from "./telegram.js";
import { generateReauthUrl, sendReauthAlert } from "./youtube-reauth.js";
import { getYouTubeAuth, validateYouTubeToken } from "./youtube-auth.service.js";
import { UploadUnconfirmedError, wasRefused } from "./youtube-upload-error.js";
import { sanitizeYoutubeTags } from "./youtube-tags.js";
import { sanitizeYoutubeDescription, sanitizeYoutubeTitle, uploadOptionFields, type YoutubeUploadOptions } from "./youtube-snippet.js";

interface YouTubeVideoInsertBody {
  snippet: { title: string; description: string; tags?: string[]; categoryId?: string };
  status?: { privacyStatus: string; selfDeclaredMadeForKids: boolean };
  paidProductPlacementDetails?: { hasPaidProductPlacement: boolean };
}

function createSanitizer(auth: YouTubeAuthConfig) {
  const secrets = [auth.clientId, auth.clientSecret, auth.refreshToken].filter(Boolean);
  return (msg: string) =>
    secrets.reduce((s, secret) => s.replace(new RegExp(secret, "g"), "***HIDDEN***"), msg);
}

async function performUpload(
  videoPath: string,
  requestBody: YouTubeVideoInsertBody,
  auth: YouTubeAuthConfig,
  config: PipelineConfig,
  logMessage: string,
  isShort?: boolean,
  part: string[] = ["snippet", "status"],
  throwIfUnconfirmed = false,
): Promise<string | null> {
  const channelId = config.managedRun?.channelId || "global";
  if (await isDailyLimitReachedAsync(config.dailyUploadLimit, channelId)) {
    logger.warn({ limit: config.dailyUploadLimit, channelId }, "⚠️ Limite diário de uploads do YouTube atingido — abortando upload");
    return null;
  }

  const oauth2Client = new google.auth.OAuth2(auth.clientId, auth.clientSecret);
  oauth2Client.setCredentials({ refresh_token: auth.refreshToken });

  const youtube = google.youtube({ version: "v3", auth: oauth2Client });
  const sanitize = createSanitizer(auth);

  logger.info({
    videoPath, title: requestBody.snippet.title, runId: config.managedRun?.runId,
    channelId: config.managedRun?.channelId, accountId: config.managedRun?.accountId, destination: config.managedRun?.channelName,
  }, logMessage);

  try {
    const res = await withRetry(
      () => youtube.videos.insert({ part, requestBody, media: { body: fs.createReadStream(videoPath) } }),
      // Single attempt: a response lost after YouTube accepted the bytes would create a second public video.
      { maxAttempts: 1, baseDelayMs: 8000, logMessage: "YouTube upload failed" }
    );

    const videoId = res.data?.id;
    const url = videoId ? (isShort ? `https://youtube.com/shorts/${videoId}` : `https://youtube.com/watch?v=${videoId}`) : null;

    if (url && videoId) {
      logger.info({ url }, "✅ Vídeo enviado com sucesso para o YouTube!");
      await notifyYoutubePublished({
        videoId, url, title: requestBody.snippet.title, channelName: config.managedRun?.channelName,
        isShort: !!isShort, tags: requestBody.snippet.tags, description: requestBody.snippet.description,
      }, config);
    }
    if (!url && throwIfUnconfirmed) throw new UploadUnconfirmedError();
    return url;
  } catch (error: any) {
    const errorMessage = sanitize(error?.message || String(error));
    if (errorMessage.includes("The user has exceeded the number of videos they may upload.")) {
      logger.warn({ channelId }, "⚠️ YouTube indicou que o limite diário de uploads foi atingido. Marcando limite atingido no estado.");
      const alreadyReached = await isDailyLimitReachedAsync(config.dailyUploadLimit, channelId);
      await setDailyLimitReachedAsync(channelId);
      if (!alreadyReached) {
        await notifyYoutubeRateLimited({ channelName: config.managedRun?.channelName, reason: "youtube-quota" }, config);
      }
    }
    const rawError = String(error?.message || error || "");
    if (rawError.includes("invalid_grant") && config.serverPublicUrl && config.managedRun?.channelId) {
      const reAuthUrl = generateReauthUrl(auth.clientId, auth.clientSecret, config.serverPublicUrl, config.managedRun.channelId);
      await sendReauthAlert(config.managedRun.channelId, config.managedRun.channelName ?? config.managedRun.channelId, reAuthUrl, config);
    }
    logger.error({ error: errorMessage }, "❌ Erro fatal no upload do YouTube após retries");
    if (throwIfUnconfirmed && !wasRefused(error)) throw new UploadUnconfirmedError();
    return null;
  }
}

/** `ignoreEnableFlag`: aprovação humana explícita (ex.: botão do Telegram) publica mesmo em processo sem ENABLE_YOUTUBE, como o servidor. */
export const uploadToYouTube = async (videoPath: string, title: string, description: string, config: PipelineConfig, tags?: string[], options?: YoutubeUploadOptions & { ignoreEnableFlag?: boolean; throwIfUnconfirmed?: boolean }): Promise<string | null> => {
  if (process.env.ENABLE_YOUTUBE !== "true" && !options?.ignoreEnableFlag) return null;

  const auth = await getYouTubeAuth(config);
  if (!auth) { logger.warn("⚠️ Credenciais do YouTube ausentes no .env. Pulando upload."); return null; }

  const validation = await validateYouTubeToken(config);
  if (!validation.valid) { logger.error({ error: validation.error }, "❌ Token do YouTube inválido - upload cancelado"); return null; }

  const uploadTags = sanitizeYoutubeTags(tags && tags.length > 0 ? tags : [...config.managedRun?.focusLabels ?? [], "shorts"]);
  const extra = uploadOptionFields(options);
  return performUpload(videoPath, {
    snippet: { title: sanitizeYoutubeTitle(title), description: sanitizeYoutubeDescription(description), tags: uploadTags, categoryId: extra.categoryId },
    status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
    ...extra.placement,
  }, auth, config, "🚀 Fazendo upload para o YouTube Shorts...", true, extra.part, options?.throwIfUnconfirmed);
};

export const uploadFullVideoToYouTube = async (videoPath: string, title: string, description: string, config: PipelineConfig, tags?: string[]): Promise<string | null> => {
  if (process.env.ENABLE_YOUTUBE !== "true") return null;

  const auth = await getYouTubeAuth(config);
  if (!auth) { logger.warn("⚠️ Credenciais do YouTube ausentes no .env. Pulando upload do vídeo completo."); return null; }

  const validation = await validateYouTubeToken(config);
  if (!validation.valid) { logger.error({ error: validation.error }, "❌ Token do YouTube inválido - upload cancelado"); return null; }

  const uploadTags = sanitizeYoutubeTags(tags && tags.length > 0 ? tags : ["viral", "curiosidades", ...config.managedRun?.focusLabels ?? []]);
  return performUpload(videoPath, { snippet: { title: sanitizeYoutubeTitle(title), description: sanitizeYoutubeDescription(description), tags: uploadTags, categoryId: "22" }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } }, auth, config, "🚀 Fazendo upload do vídeo COMPLETO para o YouTube...", false);
};

