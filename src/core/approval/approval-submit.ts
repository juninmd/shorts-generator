import fs from "node:fs";
import type { PipelineConfig } from "../../types.js";
import { getOptionalPool, type SqlClient } from "../control-plane-db.js";
import { runControlPlaneMigrations } from "../control-plane-migrations.js";
import { logger } from "../logger.js";
import { withRetry } from "../retry-backoff.js";
import { sendTelegramText, sendTelegramVideo } from "../telegram-client.js";
import { buildApprovalCaption, keyboardFor } from "./approval-card.js";
import { fileForTelegram, keepForApproval } from "./approval-files.js";
import { ApprovalStore } from "./approval-store.js";
import { waitingStatus, type ApprovalRecord, type GeneratedVideo } from "./approval-types.js";

export interface ApprovalTarget {
  readonly token: string;
  readonly chatId: string;
}

/**
 * Previews always go through the owner's bot and chat, never the channel's own Telegram account:
 * the server only listens to that bot, and a channel account may be a public audience.
 */
export function approvalTarget(
  config: Pick<PipelineConfig, "telegramBotToken" | "telegramChatId">,
  env: NodeJS.ProcessEnv = process.env,
): ApprovalTarget | null {
  const token = env.TELEGRAM_BOT_TOKEN || config.telegramBotToken;
  const chatId = env.TELEGRAM_CHAT_ID || config.telegramChatId;
  return token && chatId ? { token, chatId: String(chatId) } : null;
}

export async function sendCard(record: Pick<ApprovalRecord, "id" | "video">, target: ApprovalTarget): Promise<void> {
  const file = await fileForTelegram(record.video);
  await withRetry(
    () => sendTelegramVideo(target.token, target.chatId, file, {
      caption: buildApprovalCaption(record.video),
      reply_markup: keyboardFor(record),
    }),
    { maxAttempts: 3, baseDelayMs: 2000, logMessage: "Approval card not sent, retrying..." },
  );
}

/** Last resort when the file itself is the problem: the owner still gets to decide. */
export async function sendTextCard(record: Pick<ApprovalRecord, "id" | "video">, target: ApprovalTarget): Promise<void> {
  await sendTelegramText(target.token, target.chatId, `${buildApprovalCaption(record.video)}\n\n⚠️ Não consegui enviar o vídeo por aqui.`, {
    reply_markup: keyboardFor(record),
  });
}

/** Stores the video as waiting and shows it to the owner. Returns the approval id and the kept file. */
export async function submitForApproval(
  video: GeneratedVideo,
  config: PipelineConfig,
  db: SqlClient | null = getOptionalPool(),
): Promise<{ id: string; video: GeneratedVideo }> {
  if (!db) throw new Error("Aprovação manual precisa do banco (DATABASE_URL)");
  const target = approvalTarget(config);
  if (!target) throw new Error("Aprovação manual precisa de TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID");
  const store = new ApprovalStore(db);
  const id = ApprovalStore.newId();
  // The daily jobs may be the first process of a new version to run; two at once can collide, hence the retry.
  await withRetry(() => runControlPlaneMigrations(db), { maxAttempts: 3, baseDelayMs: 2000, logMessage: "Migrations failed, retrying..." });
  const kept = keepForApproval(id, video, config.outputDir);
  try {
    await store.create(id, kept);
  } catch (error) {
    fs.renameSync(kept.videoPath, video.videoPath);
    throw error;
  }
  try {
    await sendCard({ id, video: kept }, target);
    await store.move(id, "queued", waitingStatus(kept));
  } catch (error) {
    // The row stays "queued": the server sends the card again, so a Telegram outage never loses a video.
    logger.error({ id, error: error instanceof Error ? error.message : String(error) }, "Approval card not sent; the server will retry");
  }
  return { id, video: kept };
}
