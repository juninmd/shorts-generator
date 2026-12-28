import { queryRows, type SqlClient } from "../control-plane-db.js";

export interface HistoryItem {
  readonly flow: string;
  readonly key: string;
  readonly title: string;
  readonly createdAt: string;
}

/** What a channel already used, so topics, products and episodes are not repeated. */
export interface ContentHistory {
  recent(limit?: number): Promise<HistoryItem[]>;
  add(flow: string, key: string, title: string): Promise<void>;
}

export class DbContentHistory implements ContentHistory {
  constructor(private readonly db: SqlClient, private readonly channelId: string, private readonly now = () => new Date()) {}

  /** Newest first. */
  async recent(limit = 500): Promise<HistoryItem[]> {
    const rows = await queryRows<{ flow: string; item_key: string; title: string; created_at: string }>(
      this.db,
      `SELECT flow, item_key, title, created_at FROM content_history WHERE channel_id = $1 ORDER BY created_at DESC LIMIT ${limit}`,
      [this.channelId],
    );
    return rows.map((r) => ({ flow: r.flow, key: r.item_key, title: r.title, createdAt: r.created_at }));
  }

  async add(flow: string, key: string, title: string): Promise<void> {
    await this.db.query(
      `INSERT INTO content_history (channel_id, flow, item_key, title, created_at) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (channel_id, flow, item_key) DO UPDATE SET title = EXCLUDED.title, created_at = EXCLUDED.created_at`,
      [this.channelId, flow, key, title, this.now().toISOString()],
    );
  }
}

/** For `--dry-run`: nothing is known and nothing is remembered. */
export const emptyHistory: ContentHistory = { recent: async () => [], add: async () => {} };

/** Another take is not a repetition of the take it replaces. */
export const withoutTopic = (history: ContentHistory, topic: string): ContentHistory => ({
  recent: async (limit) => (await history.recent(limit)).filter((item) => item.key !== topic),
  add: (flow, key, title) => history.add(flow, key, title),
});

const words = (text: string): Set<string> =>
  new Set(text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));

/** Share of words two titles have in common (0 to 1). */
export function titleSimilarity(a: string, b: string): number {
  const [x, y] = [words(a), words(b)];
  const shared = [...x].filter((w) => y.has(w)).length;
  const total = new Set([...x, ...y]).size;
  return total === 0 ? 0 : shared / total;
}

const TOO_SIMILAR = 0.6;

/** YouTube demonetises near-identical videos, so a title too close to a recent one is refused. */
export const similarTitle = (title: string, history: readonly HistoryItem[]): string | undefined =>
  history.slice(0, 40).find((item) => titleSimilarity(title, item.title) >= TOO_SIMILAR)?.title;
