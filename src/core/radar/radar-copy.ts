import type { FlowResult } from "../generated/flow-types.js";
import type { SceneScript } from "../generated/scene-script.js";
import { buildDescription, buildTags } from "../generated/video-copy.js";
import { money, storeName } from "./radar-prompts.js";
import type { DealPick } from "./radar-select.js";

const HOWTO_AND_STYLE = "26";
const DEFAULT_CHANNEL_LINK = "https://t.me/o_radar_ofertas";

/** Stores whose links pay a commission (RADAR_PAID_SOURCES, comma-separated); none by default. */
export function isPaid(picks: readonly DealPick[], env: NodeJS.ProcessEnv = process.env): boolean {
  const paid = new Set((env.RADAR_PAID_SOURCES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  return picks.some((pick) => paid.has(pick.deal.source));
}

/** Date of the oldest price on screen, in Brasília time. */
function seenOn(picks: readonly DealPick[]): string {
  const dates = picks.map((pick) => pick.deal.seriesDates.at(-1)!.date).sort();
  return new Date(dates[0]!).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export const priceBadge = (picks: readonly DealPick[], paid: boolean): string =>
  `${paid ? "PUBLICIDADE · " : ""}PREÇO DE ${seenOn(picks)} · PODE MUDAR`;

export function buildRadarVideo(
  script: SceneScript,
  picks: readonly DealPick[],
  paid: boolean,
  env: NodeJS.ProcessEnv = process.env,
): VideoCopy<FlowResult["video"]> {
  const link = env.RADAR_TELEGRAM_URL || DEFAULT_CHANNEL_LINK;
  const list = picks.map(({ name, story, deal }) => `• ${name} (${storeName(deal.source)}): ${money(story.now)}, mais comum ${money(story.usual)}`);
  return {
    title: script.title,
    description: buildDescription({
      summary: script.scenes.filter((s) => s.role !== "cta").map((s) => s.narration).join(" "),
      notes: [
        paid ? "Publicidade: este vídeo tem produto com link de afiliado." : "",
        `Preços vistos em ${seenOn(picks)}; podem mudar a qualquer momento.\n${list.join("\n")}`,
        `📲 Canal no Telegram: ${link}\nAlguns links do canal podem gerar comissão, sem custo extra para você.`,
      ].filter(Boolean),
      hashtags: ["achadinhos", ...script.hashtags],
    }),
    tags: buildTags(["achadinhos", "economizar", "histórico de preço", "compras online"], script.title),
    commentText: script.question,
    upload: { categoryId: HOWTO_AND_STYLE, ...(paid ? { paidPromotion: true } : {}) },
  };
}

type VideoCopy<T> = Omit<T, "videoPath" | "previewPath" | "durationSec" | "warnings">;
