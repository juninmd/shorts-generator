import { nanoid } from "nanoid";
import { queryRows, type SqlClient } from "../control-plane-db.js";
import type { ApprovalRecord, ApprovalStatus, GeneratedVideo } from "./approval-types.js";

type Row = { id: string; status: ApprovalStatus; payload: string; youtube_url: string | null; created_at: string; updated_at: string };

const toRecord = (row: Row): ApprovalRecord => ({
  id: row.id,
  status: row.status,
  video: JSON.parse(row.payload) as GeneratedVideo,
  youtubeUrl: row.youtube_url,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Videos waiting for a decision. State lives in the database, so it survives a server restart. */
export class ApprovalStore {
  constructor(private readonly db: SqlClient, private readonly now: () => Date = () => new Date()) {}

  /** Short, URL-safe id: it has to fit Telegram's 64-byte callback_data. */
  static newId(): string {
    return nanoid(12);
  }

  async create(id: string, video: GeneratedVideo): Promise<void> {
    const at = this.now().toISOString();
    await this.db.query(
      "INSERT INTO video_approvals (id, channel_id, flow, status, payload, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, video.channelId, video.flow, "queued", JSON.stringify(video), at, at],
    );
  }

  async get(id: string): Promise<ApprovalRecord | null> {
    const rows = await queryRows<Row>(this.db, "SELECT * FROM video_approvals WHERE id = $1", [id]);
    return rows[0] ? toRecord(rows[0]) : null;
  }

  /** Atomic state change: false when another click or process already moved the row on. */
  async move(id: string, from: ApprovalStatus, to: ApprovalStatus, youtubeUrl: string | null = null): Promise<boolean> {
    const result = await this.db.query(
      "UPDATE video_approvals SET status = $1, youtube_url = $2, updated_at = $3 WHERE id = $4 AND status = $5",
      [to, youtubeUrl, this.now().toISOString(), id, from],
    );
    return result.rowCount === 1;
  }

  /** Rows that have sat in `status` for longer than `olderThanMs`, oldest first. */
  async stale(status: ApprovalStatus, olderThanMs: number, limit = 20): Promise<ApprovalRecord[]> {
    const before = new Date(this.now().getTime() - olderThanMs).toISOString();
    const rows = await queryRows<Row>(
      this.db,
      `SELECT * FROM video_approvals WHERE status = $1 AND updated_at <= $2 ORDER BY updated_at ASC LIMIT ${limit}`,
      [status, before],
    );
    return rows.map(toRecord);
  }
}
