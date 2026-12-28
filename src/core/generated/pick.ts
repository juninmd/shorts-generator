/** Stable choice by seed: the same video always gets the same option, different videos rotate through them. */
export function pickBySeed<T>(options: readonly [T, ...T[]], seed: string): T {
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return options[hash % options.length]!;
}

export const slugify = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
