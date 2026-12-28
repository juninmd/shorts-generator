import { fetchTrendingRepos, sinceDateISO, type FetchLike, type TrendingRepo } from "../trending/github-trending.js";
import { fetchReadme, isMostlyLatin, parseReadme, rawBaseUrl, type ReadmeSection } from "../trending/readme.js";
import { logger } from "../logger.js";

export type RepoKind = "repo" | "tool";

/** `repo` = rising in the last week, any subject; `tool` = AI tooling of the last months. */
const SEARCHES: Record<RepoKind, { days: number; minStars: number; topics: (string | undefined)[] }> = {
  repo: { days: 10, minStars: 150, topics: [undefined] },
  tool: { days: 120, minStars: 300, topics: ["ai-agents", "mcp", "llm"] },
};

/** Cracks, cheats and adult content climb the star ranking too, often as malware. */
const BLOCKED = /\b(crack(?:ed)?|keygen|cheats?|aimbot|warez|nsfw|porn|hentai|activator|bypass|stealer|spoofer|exploit)\b/i;
const MIN_PROSE_CHARS = 300;
const MAX_FACTS_CHARS = 6000;

/** Only GitHub's own hosts: a README author controls any other address and could point it at our network. */
export const isGithubImage = (url: string): boolean =>
  /^(github\.com|(.+\.)?githubusercontent\.com|opengraph\.githubassets\.com)$/.test(new URL(url).hostname);

export interface RepoDossier {
  readonly repo: TrendingRepo;
  readonly sections: ReadmeSection[];
  /** Text the script is held to: every number in the script has to appear here. */
  readonly facts: string;
}

export const isSafeRepo = (repo: TrendingRepo): boolean => !BLOCKED.test(`${repo.fullName.replace(/[-_/]/g, " ")} ${repo.description ?? ""}`);

function factsOf(repo: TrendingRepo, sections: ReadmeSection[]): string {
  const prose = sections.filter((s) => s.text).map((s) => `## ${s.heading}\n${s.text}`).join("\n");
  return [
    `Repositório: ${repo.fullName}`,
    `Descrição: ${repo.description ?? "(sem descrição)"}`,
    `Linguagem: ${repo.language ?? "não informada"}`,
    `Estrelas no GitHub: ${repo.stars}`,
    prose,
  ].join("\n").slice(0, MAX_FACTS_CHARS);
}

async function candidates(kind: RepoKind, now: Date, token: string | undefined, fetchImpl: FetchLike): Promise<TrendingRepo[]> {
  const { days, minStars, topics } = SEARCHES[kind];
  const found = new Map<string, TrendingRepo>();
  for (const topic of topics) {
    const repos = await fetchTrendingRepos({ sinceDate: sinceDateISO(days, now), minStars, perPage: 20, token, topic }, fetchImpl);
    for (const repo of repos) found.set(repo.fullName.toLowerCase(), repo);
  }
  return [...found.values()].sort((a, b) => b.stars - a.stars);
}

/** Best repository not used yet whose README has enough readable text to talk about and pictures to show. */
export async function findRepo(
  kind: RepoKind,
  used: ReadonlySet<string>,
  options: { now: Date; only?: string; token?: string },
  fetchImpl: FetchLike = fetch,
): Promise<RepoDossier> {
  const only = options.only?.toLowerCase();
  for (const repo of await candidates(kind, options.now, options.token, fetchImpl)) {
    const key = repo.fullName.toLowerCase();
    if (only ? key !== only : used.has(key) || !repo.language || !isSafeRepo(repo)) continue;
    try {
      const sections = parseReadme(await fetchReadme(repo.fullName, repo.defaultBranch, fetchImpl), rawBaseUrl(repo.fullName, repo.defaultBranch));
      const length = sections.reduce((sum, section) => sum + section.text.length, 0);
      const pictures = sections.some((section) => section.images.some((image) => isGithubImage(image.url)));
      if (length >= MIN_PROSE_CHARS && isMostlyLatin(sections) && (pictures || only)) return { repo, sections, facts: factsOf(repo, sections) };
    } catch (error) {
      logger.warn({ repo: repo.fullName, error: error instanceof Error ? error.message : String(error) }, "README unavailable; trying the next repository");
    }
  }
  throw new Error(`Nenhum repositório novo para o formato "${kind}"`);
}
