import type { SqlClient } from "../control-plane-db.js";
import { logger } from "../logger.js";
import { sendTelegramText } from "../telegram-client.js";
import { escapeHtml } from "../telegram-formatting.js";
import { discardFiles } from "./approval-files.js";
import { unconfirmedMessage } from "./approval-handlers.js";
import type { ApprovalStore } from "./approval-store.js";
import { waitingStatus } from "./approval-types.js";
import { sendCard, sendTextCard, type ApprovalTarget } from "./approval-submit.js";
import { findIdleChannels, markIdleReported } from "./channel-activity.js";

const MINUTE = 60_000;
/** Longer than any upload, so a rolling deploy never flags one the old pod is still finishing. */
export const STUCK_PUBLISH_MS = 20 * MINUTE;
export const RESEND_AFTER_MS = 10 * MINUTE;
export const EXPIRE_AFTER_MS = 7 * 24 * 60 * MINUTE;
/** After this long the file itself is the likely problem, not Telegram. */
export const TEXT_CARD_AFTER_MS = 60 * MINUTE;
/** Longer than the deadline of the job that makes the new takes (90 min). */
export const STUCK_REDO_MS = 120 * MINUTE;
export const TICK_MS = 5 * MINUTE;

export interface MaintenanceDeps {
  readonly store: ApprovalStore;
  readonly db: SqlClient;
  readonly target: ApprovalTarget;
}

async function step(name: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logger.error({ step: name, error: error instanceof Error ? error.message : String(error) }, "Approval maintenance step failed");
  }
}

/** One bad item never holds back the ones behind it. */
async function each<T>(name: string, items: () => Promise<T[]>, work: (item: T) => Promise<unknown>): Promise<void> {
  await step(name, async () => {
    for (const item of await items()) await step(name, () => work(item));
  });
}

/** Runs every few minutes in the server; one failing step never stops the others. */
export async function runApprovalMaintenance({ store, db, target }: MaintenanceDeps): Promise<void> {
  const tell = (text: string) => sendTelegramText(target.token, target.chatId, text);

  // Uploads cut by a crash become a question to the owner, never an automatic second upload.
  await each("interrupted", () => store.stale("publishing", STUCK_PUBLISH_MS), async (record) => {
    const { text, options } = unconfirmedMessage(record);
    await sendTelegramText(target.token, target.chatId, text, options);
    await store.move(record.id, "publishing", "unconfirmed");
  });

  // The job died in the middle of a new take: the version kept so far goes back to the owner.
  await each("redo", () => store.stale("redoing", STUCK_REDO_MS), (record) => store.move(record.id, "redoing", "queued"));

  await each("resend", () => store.stale("queued", RESEND_AFTER_MS), async (record) => {
    try {
      await sendCard(record, target);
    } catch (error) {
      if (Date.now() - Date.parse(record.createdAt) < TEXT_CARD_AFTER_MS) throw error;
      await sendTextCard(record, target);
    }
    await store.move(record.id, "queued", waitingStatus(record.video));
  });

  await each("expire", () => store.stale("pending", EXPIRE_AFTER_MS), async (record) => {
    if (!(await store.move(record.id, "pending", "expired"))) return;
    discardFiles(record.video);
    await tell(`⌛ Vencido sem decisão em 7 dias: ${escapeHtml(record.video.title)}`);
  });

  await each("idle", () => findIdleChannels(db), async (channel) => {
    await tell(`🚨 <b>${escapeHtml(channel.name)}</b> está há ${channel.hours} h sem gerar vídeo.`);
    await markIdleReported(db, channel.id);
  });
}
