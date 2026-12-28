import type { FlowResult } from "../generated/flow-types.js";
import { pickBySeed } from "../generated/pick.js";
import { buildDescription, buildTags } from "../generated/video-copy.js";
import type { TrendingRepo } from "../trending/github-trending.js";

/** Rotated because identical comments repeated across videos count as spam. */
const QUESTIONS = [
  "Você já passou por isso num projeto real? Conta como resolveu 👇",
  "Qual parte disso você faria diferente? Quero ler nos comentários 👇",
  "Isso já faz parte do seu fluxo ou ainda está na lista? 👇",
  "Que ferramenta você usa hoje para esse problema? 👇",
  "Concorda ou acha exagero? Deixa seu argumento aqui 👇",
] as const;

const SCIENCE_AND_TECHNOLOGY = "28";

export interface DevCopyInput {
  readonly title: string;
  readonly hashtags: readonly string[];
  readonly narration: readonly string[];
  readonly question?: string;
  readonly repo?: TrendingRepo;
}

/** Title, description with the source, tags and comment of an Antonio Code video. */
export function buildDevVideo(input: DevCopyInput): Pick<FlowResult["video"], "title" | "description" | "tags" | "commentText" | "upload"> {
  const source = input.repo ? `🔗 Fonte: ${input.repo.fullName} — ${input.repo.htmlUrl}` : "";
  return {
    title: input.title,
    description: buildDescription({
      summary: input.narration.join(" "),
      notes: [source],
      hashtags: ["programação", "ia", ...input.hashtags],
    }),
    tags: buildTags(["programação", "inteligência artificial", "desenvolvimento de software", "github", "antonio code"], input.title),
    commentText: input.question ?? pickBySeed(QUESTIONS, input.title),
    upload: { categoryId: SCIENCE_AND_TECHNOLOGY },
  };
}
