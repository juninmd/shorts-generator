import { InlineKeyboard, type Bot, type Context } from "grammy";
import { logger } from "../logger.js";
import { buildUnconfirmedKeyboard, keyboardFor } from "./approval-card.js";
import { discardFiles } from "./approval-files.js";
import type { ApprovalStore } from "./approval-store.js";
import { refusal } from "./approvers.js";
import { waitingStatus, type ApprovalRecord, type ApprovalStatus, type GeneratedVideo } from "./approval-types.js";
import { UploadUnconfirmedError } from "../youtube-upload-error.js";

const CALLBACK = /^apv:(pub|rej|redo|live|again):([\w-]+)$/;
type Action = "pub" | "rej" | "redo" | "live" | "again";

export interface VideoApprovalDeps {
  readonly chatId: string;
  readonly store: ApprovalStore;
  readonly publish: (video: GeneratedVideo) => Promise<string>;
}

/** Which state each button acts on, and the state it leads to. */
const MOVES: Record<Action, { from: ApprovalStatus; to: ApprovalStatus; toast: string }> = {
  pub: { from: "pending", to: "publishing", toast: "Publicando…" },
  rej: { from: "pending", to: "rejected", toast: "Descartado" },
  redo: { from: "pending", to: "redo", toast: "Vou refazer" },
  live: { from: "unconfirmed", to: "published", toast: "Anotado" },
  again: { from: "unconfirmed", to: "publishing", toast: "Publicando…" },
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Telegram drops a click answer after a while; losing the toast must not lose the decision. */
async function quietly(what: string, work: Promise<unknown>): Promise<void> {
  await work.catch((error) => logger.warn({ what, error: messageOf(error) }, "Telegram approval message failed"));
}

const buttons = (ctx: Context, keyboard: InlineKeyboard) =>
  quietly("buttons", ctx.editMessageReplyMarkup({ reply_markup: keyboard }));

async function publish(ctx: Context, record: ApprovalRecord, deps: VideoApprovalDeps): Promise<void> {
  await quietly("progress", ctx.reply("⏳ Publicando no YouTube…"));
  let url: string;
  try {
    url = await deps.publish(record.video);
  } catch (error) {
    const video = { ...record.video, unconfirmed: record.video.unconfirmed || error instanceof UploadUnconfirmedError };
    await deps.store.move(record.id, "publishing", waitingStatus(video));
    logger.error({ id: record.id, error: messageOf(error) }, "Approved video not published");
    await buttons(ctx, keyboardFor({ id: record.id, video }));
    return quietly("failure", ctx.reply(`❌ Falha ao publicar: ${messageOf(error)}`));
  }
  await deps.store.move(record.id, "publishing", "published", url);
  discardFiles(record.video);
  await quietly("success", ctx.reply(`✅ Publicado: ${url}`));
}

async function decide(ctx: Context, action: Action, id: string, deps: VideoApprovalDeps): Promise<void> {
  const toast = (text: string) => quietly("toast", ctx.answerCallbackQuery({ text }));
  const record = await deps.store.get(id);
  // The bible channel already approves from its chat, group or not; it only gains the list.
  const refused = refusal(ctx, deps.chatId, record?.video.flow === "bible");
  if (refused) return toast(refused);
  if (!record) return toast("Vídeo não encontrado");
  const { from, to, toast: message } = MOVES[action];
  // Only the click that wins this update acts, so a double tap can never publish twice.
  if (!(await deps.store.move(id, from, to))) return toast("Já tratado");
  logger.info({ id, action, by: ctx.from?.id }, "Approval decided");
  await toast(message);
  await buttons(ctx, new InlineKeyboard());
  if (to === "publishing") return publish(ctx, record, deps);
  // A new take may be impossible (the product left the radar), so this one stays until the other exists.
  if (to !== "redo") discardFiles(record.video);
  const notes: Partial<Record<Action, string>> = {
    rej: "🗑 Vídeo descartado.", redo: "🔁 Pedido anotado: a nova versão chega aqui em até uma hora.", live: "✅ Marcado como publicado.",
  };
  await quietly("note", ctx.reply(notes[action]!));
}

export function registerVideoApproval(bot: Bot, deps: VideoApprovalDeps): void {
  bot.callbackQuery(CALLBACK, async (ctx) => {
    const [, action, id] = ctx.match as RegExpMatchArray;
    await decide(ctx, action as Action, id!, deps);
  });
}

export const unconfirmedMessage = (record: ApprovalRecord) => ({
  text: `⚠️ O envio de "${record.video.title}" foi interrompido. Confira no YouTube Studio se ele entrou no ar.`,
  options: { reply_markup: buildUnconfirmedKeyboard(record.id), parse_mode: undefined },
});
