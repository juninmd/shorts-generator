import { getOptionalPool, queryRows, type SqlClient } from "../control-plane-db.js";
import { logger } from "../logger.js";

/** A daily job drifts a little, so "a day without videos" is only called after 26 hours. */
export const DAILY_IDLE_HOURS = 26;

/** Heartbeat of a channel: called whenever a video is finished. Never breaks the run that made it. */
export async function recordChannelActivity(
  channelId: string,
  idleAfterHours = DAILY_IDLE_HOURS,
  db: SqlClient | null = getOptionalPool(),
  now: Date = new Date(),
): Promise<void> {
  if (!db) return;
  try {
    await db.query(
      `INSERT INTO channel_activity (channel_id, last_generated_at, idle_after_hours, alerted_at) VALUES ($1,$2,$3,NULL)
       ON CONFLICT (channel_id) DO UPDATE SET last_generated_at = EXCLUDED.last_generated_at,
       idle_after_hours = EXCLUDED.idle_after_hours, alerted_at = NULL`,
      [channelId, now.toISOString(), idleAfterHours],
    );
  } catch (error) {
    logger.warn({ channelId, error: error instanceof Error ? error.message : String(error) }, "Channel heartbeat not recorded");
  }
}

export interface IdleChannel {
  readonly id: string;
  readonly name: string;
  readonly hours: number;
}

/** Active channels that stopped producing and were not reported since. */
export async function findIdleChannels(db: SqlClient, now: Date = new Date()): Promise<IdleChannel[]> {
  const rows = await queryRows<{ channel_id: string; name: string; last_generated_at: string; idle_after_hours: number }>(
    db,
    `SELECT a.channel_id, c.name, a.last_generated_at, a.idle_after_hours FROM channel_activity a
     JOIN managed_channels c ON c.id = a.channel_id WHERE c.status = 'active' AND a.alerted_at IS NULL`,
  );
  const idle: IdleChannel[] = [];
  for (const row of rows) {
    const hours = Math.floor((now.getTime() - new Date(row.last_generated_at).getTime()) / 3_600_000);
    if (hours < row.idle_after_hours) continue;
    idle.push({ id: row.channel_id, name: row.name, hours });
  }
  return idle;
}

/** Called after the owner was told, so an alert lost on the way is sent again. */
export async function markIdleReported(db: SqlClient, channelId: string, now: Date = new Date()): Promise<void> {
  await db.query("UPDATE channel_activity SET alerted_at = $1 WHERE channel_id = $2", [now.toISOString(), channelId]);
}
