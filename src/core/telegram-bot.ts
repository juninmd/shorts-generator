import { Bot } from "grammy";
import type { PipelineConfig } from "../types.js";
import { logger } from "./logger.js";
import { withRetry } from "./retry-backoff.js";
import { sendTelegramText } from "./telegram-client.js";

export function getBot(config: PipelineConfig): Bot | null {
  if (!config.telegramBotToken || !config.telegramChatId) return null;
  return new Bot(config.telegramBotToken);
}

export async function sendTelegramMessage(
  config: PipelineConfig,
  text: string,
  options?: any
) {
  if (!getBot(config)) return null;

  return withRetry(
    () => sendTelegramText(config.telegramBotToken!, config.telegramChatId!, text, options),
    { maxAttempts: 3, baseDelayMs: 2000, logMessage: "Telegram message sending failed, retrying..." }
  );
}
