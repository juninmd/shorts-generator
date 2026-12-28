import type { FlowResult } from "../generated/flow-types.js";
import { buildDescription, buildTags } from "../generated/video-copy.js";
import type { Episode, Game } from "./game-types.js";

const GAMING = "20";

type VideoCopy = Pick<FlowResult["video"], "title" | "description" | "tags" | "commentText" | "upload">;

const sources = (game: Game): string => `Fontes: ${game.sources.join(" · ")}`;
const tags = (game: Game, title: string): string[] => buildTags([game.name, `história de ${game.name}`, "história dos jogos", "lore"], title);

export function buildEpisodeVideo(game: Game, episode: Episode, part: number): VideoCopy {
  return {
    title: episode.title,
    description: buildDescription({
      summary: episode.scenes.slice(0, -1).map((s) => s.narration).join(" "),
      notes: [`Parte ${part} de ${game.episodes.length} da história de ${game.name}. Contém spoilers.`, sources(game), game.notice],
      hashtags: ["games", ...episode.hashtags],
    }),
    tags: tags(game, episode.title),
    commentText: episode.question,
    upload: { categoryId: GAMING },
  };
}

export function buildCompilationVideo(game: Game): VideoCopy {
  const title = `${game.name}: a história completa da campanha, explicada`;
  return {
    title,
    description: [
      `A campanha inteira de ${game.name}, do começo ao final, contada e comentada em português. Contém spoilers.`,
      game.episodes.map((episode, i) => `${i + 1}. ${episode.title}`).join("\n"),
      sources(game),
      game.notice,
      "#games #historiadosgames",
    ].join("\n\n"),
    tags: tags(game, title).filter((tag) => tag !== "shorts"),
    commentText: `Qual parte da história de ${game.name} mais te marcou?`,
    upload: { categoryId: GAMING },
  };
}
