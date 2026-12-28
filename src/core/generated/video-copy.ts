import { sanitizeYoutubeTags } from "../youtube-tags.js";

export interface CopyInput {
  readonly summary: string;
  /** Extra paragraphs, such as sources and notices, in order. */
  readonly notes: readonly string[];
  readonly hashtags: readonly string[];
}

const hashtag = (text: string): string =>
  `#${text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")}`;

/** Description: what the video says first (it is what search reads), then sources, then hashtags. */
export function buildDescription({ summary, notes, hashtags }: CopyInput): string {
  const tags = [...new Set(["#shorts", ...hashtags.map(hashtag)])].filter((t) => t.length > 1).slice(0, 6);
  return [summary, ...notes, tags.join(" ")].filter(Boolean).join("\n\n");
}

export const buildTags = (fixed: readonly string[], title: string): string[] =>
  sanitizeYoutubeTags(["shorts", ...fixed, ...title.split(/\s+/).filter((word) => word.length > 3)]);
