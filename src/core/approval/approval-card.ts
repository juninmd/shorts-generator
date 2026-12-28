import { InlineKeyboard } from "grammy";
import { escapeHtml, escapeHtmlWithin } from "../telegram-formatting.js";
import type { ApprovalRecord, GeneratedVideo } from "./approval-types.js";

const CAPTION_MAX_CHARS = 1000;
const FLOW_LABELS: Record<string, string> = {
  bible: "📖 Bíblico", dev: "💻 Antonio Code", animated: "💻 Antonio Code", achados: "🛒 Achadinhos", game: "🎮 Game Talk Arena", cuts: "✂️ Corte", quiz: "🧠 Quiz",
};

/** The decision buttons; "Refazer" only appears when the flow knows how to make another take. */
export function buildDecisionKeyboard(id: string, canRedo: boolean): InlineKeyboard {
  const keyboard = new InlineKeyboard().text("✅ Publicar", `apv:pub:${id}`).text("🗑 Descartar", `apv:rej:${id}`);
  return canRedo ? keyboard.row().text("🔁 Refazer", `apv:redo:${id}`) : keyboard;
}

/** Shown when an upload was cut short and nobody can tell whether YouTube received it. */
export const buildUnconfirmedKeyboard = (id: string): InlineKeyboard =>
  new InlineKeyboard().text("✅ Já está no ar", `apv:live:${id}`).text("🔁 Enviar de novo", `apv:again:${id}`);

export const keyboardFor = (record: Pick<ApprovalRecord, "id" | "video">): InlineKeyboard =>
  record.video.unconfirmed ? buildUnconfirmedKeyboard(record.id) : buildDecisionKeyboard(record.id, Boolean(record.video.redo));

/** Telegram caption: what will be published, any problem found, and the comment that goes with it. */
export function buildApprovalCaption(video: GeneratedVideo): string {
  const warnings = (video.warnings ?? []).map((w) => `⚠️ <b>${escapeHtmlWithin(w, 120)}</b>`);
  // The link comes from a third party, so whoever approves has to see where it leads.
  const links = [...new Set(video.description.match(/https?:\/\/\S+/g) ?? [])];
  const head = [
    `${FLOW_LABELS[video.flow] ?? "🎬 Vídeo"} — <b>aguardando aprovação</b>`,
    `📺 <b>Canal:</b> ${escapeHtmlWithin(video.channelName ?? video.channelId, 60)}`,
    `📌 <b>${escapeHtml(video.title)}</b>`,
    `⏱ <b>Duração:</b> ${video.durationSec.toFixed(0)}s`,
    ...(video.upload?.paidPromotion ? ["💰 Sai marcado como promoção paga"] : []),
    ...links.slice(0, 2).map((link) => `🔗 ${escapeHtmlWithin(link, 120)}`),
    ...warnings.slice(0, 3),
    "",
    "💬 <b>Comentário:</b>",
  ].join("\n");
  const budget = CAPTION_MAX_CHARS - head.length - "\n<i></i>".length;
  return `${head}\n<i>${escapeHtmlWithin(video.commentText, budget)}</i>`;
}
