import { pickBySeed } from "../generated/pick.js";
import type { SceneScript } from "../generated/scene-script.js";
import { money, storeName } from "./radar-prompts.js";
import { dealKey, type DealPick } from "./radar-select.js";

const HOOKS = [
  "Será que esse preço caiu mesmo ou é só maquiagem?",
  "Antes de comprar, olha o que o histórico de preço mostra.",
  "Preço baixo engana. Por isso eu olho o histórico.",
  "Vale a pena agora ou é melhor esperar?",
] as const;

const CTA = "O histórico e os outros achados estão no canal do Telegram, O Radar Ofertas. O link fica no perfil do canal.";

const comparison = ({ story }: DealPick): string =>
  `O preço mais comum que o radar viu foi ${money(story.usual)}. Agora apareceu por ${money(story.now)}.`;

/** Three products share one minute, so each gets half the words. */
const shortComparison = ({ story }: DealPick): string => `O mais comum era ${money(story.usual)}. Agora, ${money(story.now)}.`;

const TITLE_MAX = 70;
/** The product name gives way, at a word, so the rest of the title is never cut. */
const titled = (before: string, name: string, after: string): string => {
  const room = TITLE_MAX - before.length - after.length;
  return before + (name.length <= room ? name : name.slice(0, room + 1).replace(/\s+\S*$/, "")) + after;
};

/** Plain script made only of the radar's own numbers, for when the LLM is down or keeps inventing. */
export function radarTemplate(picks: readonly [DealPick, ...DealPick[]]): SceneScript {
  const [first] = picks;
  const question = "Você confere o histórico de preço antes de comprar?";
  const hook = { role: "hook" as const, heading: "Caiu mesmo?", narration: pickBySeed(HOOKS, picks.map((p) => dealKey(p.deal)).join()) };
  const cta = { role: "cta" as const, heading: "Link no perfil", narration: CTA };
  if (picks.length > 1) {
    return {
      title: titled(`${picks.length} achados que caíram de preço: `, first.name, ""),
      hashtags: ["achadinhos", "economia"],
      question,
      scenes: [hook, ...picks.map((pick, i) => ({
        role: "body" as const, heading: `Achado ${i + 1}`, narration: `${pick.name}, na ${storeName(pick.deal.source)}. ${shortComparison(pick)}`,
      })), cta],
    };
  }
  return {
    title: titled("", first.name, ": o preço caiu mesmo?"),
    hashtags: ["achadinhos", "economia"],
    question,
    scenes: [
      hook,
      { role: "body", heading: "O produto", narration: `O achado é ${first.name}, na loja ${storeName(first.deal.source)}.` },
      { role: "body", heading: "O histórico", narration: comparison(first) },
      { role: "body", heading: "Antes de comprar", narration: "Confira o vendedor, as medidas e o prazo de entrega. O preço pode mudar a qualquer momento. Se você não precisa, não compre só porque caiu." },
      cta,
    ],
  };
}
