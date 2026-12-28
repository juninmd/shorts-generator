import type { Bot } from "grammy";
import type { PipelineConfig } from "../../types.js";
import { getOptionalPool } from "../control-plane-db.js";
import { startBibleApproval } from "../faceless/bible-approval.js";
import { registerVideoApproval } from "./approval-handlers.js";
import { runApprovalMaintenance, TICK_MS } from "./approval-maintenance.js";
import { publishApprovedVideo } from "./approval-publish.js";
import { ApprovalStore } from "./approval-store.js";
import { approvalTarget } from "./approval-submit.js";

/**
 * Listens for the owner's decisions. One bot serves both the generic cards and the older bible
 * cards already in the chat, because Telegram allows a single poller per token.
 */
export function startApprovals(config: Pick<PipelineConfig, "telegramBotToken" | "telegramChatId" | "outputDir">): Bot | null {
  const db = getOptionalPool();
  const target = approvalTarget(config);
  if (!db || !target) return startBibleApproval(config);
  const store = new ApprovalStore(db);
  const bot = startBibleApproval(config, undefined, (instance) =>
    registerVideoApproval(instance, { chatId: target.chatId, store, publish: publishApprovedVideo }));
  setInterval(() => void runApprovalMaintenance({ store, db, target }), TICK_MS).unref();
  return bot;
}
