import type { ShortClip } from "../types.js";

/** Longer than this is a sentence, not a hook card: fall back to the title. */
const MAX_HOOK_CHARS = 60;

/** Accent-free, lower-case stems (first 5 letters) of the words with 4+ letters. */
function stems(text: string): string[] {
  const plain = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return (plain.match(/[a-z0-9]{4,}/g) ?? []).map((word) => word.slice(0, 5));
}

/**
 * Text of the hook card: the analysis' `hookLine` when it is short and shares at least one
 * word stem with what is said in the clip (a line that names nothing spoken is not trusted),
 * otherwise the clip title.
 */
export function hookText(clip: Pick<ShortClip, "title" | "hookLine" | "transcript" | "words">): string {
  const line = (clip.hookLine ?? "").replace(/\s+/g, " ").trim();
  if (!line || line.length > MAX_HOOK_CHARS) return clip.title;
  const spoken = new Set(stems([...clip.transcript.map((segment) => segment.text), ...clip.words.map((word) => word.word)].join(" ")));
  return stems(line).some((stem) => spoken.has(stem)) ? line : clip.title;
}
