/** Who pressed a button, as far as Telegram tells. */
export interface Presser {
  readonly chat?: { readonly id: number };
  readonly from?: { readonly id: number };
}

/** Telegram user ids allowed to decide, from `TELEGRAM_APPROVER_IDS`. */
const approverIds = (env: NodeJS.ProcessEnv): string[] =>
  (env.TELEGRAM_APPROVER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean);

/** Groups and channels have negative ids; there the chat alone does not say who is deciding. */
const isPrivate = (chatId: string): boolean => !chatId.startsWith("-");

/** Why this person may not decide, or null when they may. `anyMember`: a group without a list is accepted. */
export function refusal(ctx: Presser, chatId: string, anyMember = false, env: NodeJS.ProcessEnv = process.env): string | null {
  if (String(ctx.chat?.id) !== chatId) return "Não autorizado";
  const ids = approverIds(env);
  if (ids.length > 0) return ids.includes(String(ctx.from?.id)) ? null : "Não autorizado";
  return anyMember || isPrivate(chatId) ? null : `Em grupo ou canal, defina TELEGRAM_APPROVER_IDS (seu id: ${ctx.from?.id})`;
}
