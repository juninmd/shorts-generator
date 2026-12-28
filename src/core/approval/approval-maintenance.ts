import type { SqlClient } from "../control-plane-db.js";
import { logger } from "../logger.js";
import { sendTelegramText } from "../telegram-client.js";
import { escapeHtml } from "../telegram-formatting.js";
import { discardFiles } from "./approval-files.js";
import { unconfirmedMessage } from "./approval-handlers.js";
import type { ApprovalStore } from "./approval-store.js";
import { sendCard, type ApprovalTarget } from "./approval-submit.js";
import { takeIdleChannels } from "./channel-activity.js";

const MINUTE = 60_000;
/** Longer than any upload, so a rolling deploy never flags one the old pod is still finishing. */
export const STUCK_PUBLISH_MS = 20 * MINUTE;
export const RESEND_AFTER_MS = 10 * MINUTE;
export const EXPIRE_AFTER_MS = 7 * 24 * 60 * MINUTE;
export const TICK_MS = 5 * MINUTE;

export interface MaintenanceDeps {
  readonly store: ApprovalStore;
  readonly db: SqlClient;
  readonly target: ApprovalTarget;
}

async function step(name: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logger.error({ step: name, error: error instanceof Error ? error.message : String(error) }, "Approval maintenance step failed");
  }
}

/** Uploads cut by a crash become a question to the owner, never an automatic second upload. */
async function askAboutInterrupted({ store, target }: MaintenanceDeps): Promise<void> {
  for (const record of await store.stale("publishing", STUCK_PUBLISH_MS)) {
    const { text, options } = unconfirmedMessage(record);
    await sendTelegramText(target.token, target.chatId, text, options);
    await store.move(record.id, "publishing", "unconfirmed");
  }
}

async function resendCards({ store, target }: MaintenanceDeps): Promise<void> {
  for (const record of await store.stale("queued", RESEND_AFTER_MS)) {
    await sendCard(record, target);
    await store.move(record.id, "queued", "pending");
  }
}

async function expireForgotten({ store, target }: MaintenanceDeps): Promise<void> {
  for (const record of await store.stale("pending", EXPIRE_AFTER_MS)) {
    if (!(await store.move(record.id, "pending", "expired"))) continue;
    discardFiles(record.video);
    await sendTelegramText(target.token, target.chatId, `⌛ Vencido sem decisão em 7 dias: ${escapeHtml(record.video.title)}`);
  }
}

async function warnIdleChannels({ db, target }: MaintenanceDeps): Promise<void> {
  for (const channel of await takeIdleChannels(db)) {
    await sendTelegramText(target.token, target.chatId, `🚨 <b>${escapeHtml(channel.name)}</b> está há ${channel.hours} h sem gerar vídeo.`);
  }
}

/** Runs every few minutes in the server; one failing step never stops the others. */
export async function runApprovalMaintenance(deps: MaintenanceDeps): Promise<void> {
  await step("interrupted", () => askAboutInterrupted(deps));
  await step("resend", () => resendCards(deps));
  await step("expire", () => expireForgotten(deps));
  await step("idle", () => warnIdleChannels(deps));
}
