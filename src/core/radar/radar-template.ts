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

/** Plain script made only of the radar's own numbers, for when the LLM is down or keeps inventing. */
export function radarTemplate(picks: readonly [DealPick, ...DealPick[]]): SceneScript {
  const [first] = picks;
  const question = "Você confere o histórico de preço antes de comprar?";
  const hook = { role: "hook" as const, heading: "Caiu mesmo?", narration: pickBySeed(HOOKS, picks.map((p) => dealKey(p.deal)).join()) };
  const cta = { role: "cta" as const, heading: "Link no perfil", narration: CTA };
  if (picks.length > 1) {
    return {
      title: `${picks.length} achados que caíram de preço: ${first.name}`.slice(0, 70).trim(),
      hashtags: ["achadinhos", "economia"],
      question,
      scenes: [hook, ...picks.map((pick, i) => ({
        role: "body" as const, heading: `Achado ${i + 1}`, narration: `${pick.name}, na loja ${storeName(pick.deal.source)}. ${comparison(pick)}`,
      })), cta],
    };
  }
  return {
    title: `${first.name}: o preço caiu mesmo?`.slice(0, 70).trim(),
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
