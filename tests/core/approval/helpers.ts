import { runControlPlaneMigrations } from "../../../src/core/control-plane-migrations.js";
import type { SqlClient } from "../../../src/core/control-plane-db.js";
import { getLocalPool } from "../../../src/core/sqlite-db.js";
import type { GeneratedVideo } from "../../../src/core/approval/approval-types.js";

export async function testDb(): Promise<SqlClient> {
  const db = getLocalPool({ databaseUrl: "sqlite::memory:" } as never) as unknown as SqlClient;
  await runControlPlaneMigrations(db as never);
  return db;
}

export async function addChannel(db: SqlClient, id: string, status = "active"): Promise<void> {
  await db.query(
    `INSERT INTO managed_channels (id, slug, name, description, status, logo_path, watermark_text, channel_type, created_at, updated_at)
     VALUES ($1,$2,$3,'',$4,NULL,'','generated','2026-01-01','2026-01-01')`,
    [id, id, `Canal ${id}`, status],
  );
}

export const video = (over: Partial<GeneratedVideo> = {}): GeneratedVideo => ({
  channelId: "antonio-code", flow: "dev", videoPath: "/out/v.mp4", durationSec: 42, title: "Título <b>",
  description: "d", tags: ["a"], commentText: "pergunta?", ...over,
});
