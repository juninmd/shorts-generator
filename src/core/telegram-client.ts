import { Bot, InputFile, type Api } from "grammy";

type TextOptions = NonNullable<Parameters<Api["sendMessage"]>[2]>;
type VideoOptions = NonNullable<Parameters<Api["sendVideo"]>[2]>;

/**
 * Every outgoing Telegram message goes through here, so the HTML parse mode
 * and streaming flag are set once and call sites pass only what differs.
 */
export function sendTelegramText(token: string, chatId: string, text: string, options: TextOptions = {}) {
  return new Bot(token).api.sendMessage(chatId, text, { parse_mode: "HTML", ...options });
}

export function sendTelegramVideo(token: string, chatId: string, videoPath: string, options: VideoOptions = {}) {
  return new Bot(token).api.sendVideo(chatId, new InputFile(videoPath), {
    parse_mode: "HTML",
    supports_streaming: true,
    ...options,
  });
}
