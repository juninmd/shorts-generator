import { sendTelegramText } from "../core/telegram-client.js";
import type { ChannelBundleRepository } from "../core/channel-bundle-repository.js";
import type { createSecretStore } from "../core/secret-store.js";
import { logger } from "../core/logger.js";
import { escapeHtml } from "./html-escape.js";

type Bundle = Exclude<Awaited<ReturnType<ChannelBundleRepository["getBundle"]>>, null>;

/** Tells the channel's Telegram chat that its YouTube token was renewed. Never throws. */
export async function notifyTokenRefreshed(input: {
  channelId: string;
  bundle: Bundle;
  secretStore: ReturnType<typeof createSecretStore>;
  authorizedChannelTitle: string;
}): Promise<void> {
  const { channelId, bundle, secretStore, authorizedChannelTitle } = input;
  // Notify the CHANNEL's own Telegram chat, not the global env one — each
  // managed channel has its own telegram publishing account.
  // The token is already stored at this point: a Telegram failure (401 from a
  // stale bot token, for instance) must NOT turn a completed authorization
  // into an error page, which is exactly what used to happen here.
  try {
    let botToken = process.env.TELEGRAM_BOT_TOKEN;
    let chatId = process.env.TELEGRAM_CHAT_ID;
    const telegramAccount = bundle.publishingAccounts.find(a => a.provider === "telegram");
    if (telegramAccount) {
      try {
        botToken = secretStore.decryptToken(channelId, telegramAccount.id, telegramAccount.encryptedToken);
        chatId = telegramAccount.accountIdentifier;
      } catch (e) {
        logger.warn({ channelId, error: e instanceof Error ? e.message : String(e) }, "Could not resolve channel Telegram account; falling back to global");
      }
    }
    if (botToken && chatId) {
      const linked = authorizedChannelTitle
        ? `📺 <b>Conta YouTube vinculada:</b> ${escapeHtml(authorizedChannelTitle)}`
        : `⚠️ Não foi possível ler o canal autorizado (verifique manualmente).`;
      await sendTelegramText(
        botToken,
        chatId,
        `✅ <b>Token YouTube atualizado!</b>\nCanal interno: <b>${escapeHtml(bundle.channel.name)}</b>\n${linked}\n\n<i>⚠️ Se a conta vinculada acima não for a esperada, refaça a autorização e escolha o canal correto na tela do Google.</i>`,
      );
    }
  } catch (notifyError) {
    logger.warn({ channelId, error: notifyError instanceof Error ? notifyError.message : String(notifyError) }, "Failed to notify Telegram about the refreshed token");
  }
}
