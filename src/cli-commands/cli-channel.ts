import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { parseArgs } from "node:util";
import { discardFiles } from "../core/approval/approval-files.js";
import { approvalTarget } from "../core/approval/approval-submit.js";
import { ApprovalStore } from "../core/approval/approval-store.js";
import { ChannelAffiliateRepository } from "../core/channel-affiliate-repository.js";
import { ChannelBundleRepository } from "../core/channel-bundle-repository.js";
import { buildManagedPipelineConfig, ChannelConfigResolver } from "../core/channel-config-resolver.js";
import { loadConfig } from "../core/config.js";
import { loadControlPlaneConfig } from "../core/control-plane-config.js";
import { getControlPlanePool } from "../core/control-plane-db.js";
import { runControlPlaneMigrations } from "../core/control-plane-migrations.js";
import { DbContentHistory, emptyHistory } from "../core/generated/content-history.js";
import { deliverChannelVideo, FLOWS, generateForChannel } from "../core/generated/channel-run.js";
import type { Flow } from "../core/generated/flow-types.js";
import { resolveScriptWriter } from "../core/generated/script-writer.js";
import { escapeHtml } from "../core/telegram-formatting.js";
import { sendTelegramText } from "../core/telegram-client.js";
import { logger } from "../core/logger.js";
import { withRetry } from "../core/retry-backoff.js";
import { createSecretStore } from "../core/secret-store.js";
import { runCompareScripts } from "./cli-compare-scripts.js";
import type { PipelineConfig } from "../types.js";

export const CHANNEL_USAGE =
  "Usage: bun run cli generate:channel --flow dev|achados|game (--managed-channel <id> | --dry-run) [--format <formato>] [--topic <assunto>]";

async function managedConfig(channelId: string): Promise<{ config: PipelineConfig; history: DbContentHistory }> {
  const controlPlane = loadControlPlaneConfig();
  const db = getControlPlanePool(controlPlane);
  await runControlPlaneMigrations(db);
  const resolver = new ChannelConfigResolver(new ChannelBundleRepository(db), createSecretStore(controlPlane), new ChannelAffiliateRepository(db));
  const runId = randomUUID();
  const resolved = await resolver.resolveRunConfig(runId, channelId);
  return { config: buildManagedPipelineConfig(loadConfig(), runId, resolved), history: new DbContentHistory(db, channelId) };
}

/** Best effort: a warning that cannot be sent must not fail a job that already delivered. */
async function warnOwner(config: PipelineConfig, text: string): Promise<void> {
  const target = approvalTarget(config);
  try {
    if (target) await sendTelegramText(target.token, target.chatId, escapeHtml(text));
  } catch (error) {
    logger.warn({ error, text }, "Could not warn the owner");
  }
}

/**
 * `generate:channel` — one video of a generated channel, then approval in Telegram (or publishing, when
 * the channel is automatic). `--dry-run` renders locally: no database, no Telegram, no upload.
 */
export async function runChannelCommand(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      flow: { type: "string" }, "managed-channel": { type: "string" }, format: { type: "string" },
      topic: { type: "string" }, "dry-run": { type: "boolean", default: false },
    },
  });
  const flow = Object.hasOwn(FLOWS, values.flow ?? "") ? FLOWS[values.flow as Flow["name"]] : undefined;
  const channelId = values["managed-channel"];
  const dryRun = values["dry-run"];
  if (!flow || (!channelId && !dryRun)) throw new Error(CHANNEL_USAGE);

  const { config, history } = dryRun ? { config: { ...loadConfig(), watermarkText: process.env.WATERMARK_TEXT ?? "" }, history: emptyHistory } : await managedConfig(channelId!);
  const { video, delivered } = await generateForChannel(flow, config, history, {
    write: resolveScriptWriter(config), format: values.format, topic: values.topic,
  });
  if (dryRun) {
    fs.writeFileSync(`${video.videoPath}.json`, JSON.stringify(video, null, 2), "utf-8");
    console.log(`Vídeo gerado: ${video.videoPath} (${video.durationSec.toFixed(1)}s)`);
    return;
  }
  const delivery = await deliverChannelVideo(flow, video, config);
  // The owner already has the video: failing the job here would only make and send it again.
  await withRetry(delivered).catch(async (error: unknown) => {
    logger.error({ channelId, title: video.title, error }, "Delivered, but not remembered as made");
    await warnOwner(config, `⚠️ "${video.title}" foi entregue, mas não consegui anotar no histórico. O próximo vídeo de ${channelId} pode repetir o assunto: descarte se vier igual.`);
  });
  logger.info({ channelId, flow: flow.name, ...delivery }, "generate:channel completed");
}

/**
 * `approval:redo` — makes another take of every video whose "Refazer" button was pressed. A take that
 * cannot be made (the product left the radar, the voice is down) is reported and the current one comes back.
 */
export async function runApprovalRedoCommand(run: typeof runChannelCommand = runChannelCommand): Promise<void> {
  const db = getControlPlanePool(loadControlPlaneConfig());
  await runControlPlaneMigrations(db);
  const store = new ApprovalStore(db);
  for (const { id, video } of await store.stale("redo", 0, 3)) {
    // Taken first: a second run started meanwhile must not make the same video again.
    if (!(await store.move(id, "redo", "redoing"))) continue;
    try {
      await run([...(video.redo ?? [])]);
      await store.move(id, "redoing", "redone");
      discardFiles(video);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error({ id, reason }, "Redo failed");
      process.exitCode = 1;
      // The server shows the version we still have again.
      await store.move(id, "redoing", "queued");
      await warnOwner(loadConfig(), `⚠️ Não consegui refazer "${video.title}": ${reason.slice(0, 300)}. A versão atual volta para aprovação em alguns minutos.`);
    }
  }
}

export async function runChannelCli(argv: string[]): Promise<void> {
  const [command, ...args] = argv;
  if (command === "approval:redo") return runApprovalRedoCommand();
  if (command === "compare:scripts") return runCompareScripts(argv);
  return runChannelCommand(args);
}
