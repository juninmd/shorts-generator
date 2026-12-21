export const EVO_AGENT_FEED = "https://juninmd.github.io/evo-agent/feed.xml";

export interface FeedEntry { title: string; link: string; summary: string; categories: string[] }

const decode = (s: string): string =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");

/** Entradas de um feed Atom (título, link, resumo, categorias), da mais nova para a mais antiga. */
export function parseAtomFeed(xml: string): FeedEntry[] {
  const pick = (block: string, tag: string) => decode(block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1]?.trim() ?? "");
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => ({
    title: pick(m[1]!, "title"),
    link: m[1]!.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? "",
    summary: pick(m[1]!, "summary"),
    categories: [...m[1]!.matchAll(/<category term="([^"]+)"/g)].map((c) => c[1]!),
  })).filter((e) => e.title);
}

export async function fetchFeedEntries(url = EVO_AGENT_FEED, limit = 5): Promise<FeedEntry[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Feed ${url} respondeu ${res.status}`);
  return parseAtomFeed(await res.text()).slice(0, limit);
}
