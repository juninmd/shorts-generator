-- Migration 015: per-channel approval mode, pending videos, topics already used and channel heartbeat.
-- Rollback: DROP TABLE video_approvals, content_history, channel_activity;
--           ALTER TABLE managed_channels DROP COLUMN approval_mode;
ALTER TABLE managed_channels ADD COLUMN IF NOT EXISTS approval_mode TEXT NOT NULL DEFAULT 'default';

CREATE TABLE IF NOT EXISTS video_approvals (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  flow TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'pending', 'publishing', 'unconfirmed', 'published', 'rejected', 'redo', 'redoing', 'redone', 'expired')),
  payload TEXT NOT NULL,
  youtube_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS video_approvals_status_idx ON video_approvals (status, updated_at);

CREATE TABLE IF NOT EXISTS content_history (
  channel_id TEXT NOT NULL,
  flow TEXT NOT NULL,
  item_key TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (channel_id, flow, item_key)
);
CREATE INDEX IF NOT EXISTS content_history_recent_idx ON content_history (channel_id, created_at);

CREATE TABLE IF NOT EXISTS channel_activity (
  channel_id TEXT PRIMARY KEY,
  last_generated_at TEXT NOT NULL,
  idle_after_hours INTEGER NOT NULL,
  alerted_at TEXT
);
