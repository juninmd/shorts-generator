import type { AchadosProduct } from "./achados-product.js";
import type { AchadosScene, AchadosScript } from "./achados-script.js";

const LEADS = ["Primeiro:", "E tem mais:", "E o melhor:"] as const;
const ARTICLES = new Set(["o", "a", "os", "as", "um", "uma"]);
const DANGLING = new Set([...ARTICLES, "e", "de", "do", "da", "dos", "das", "com", "que", "na", "no", "em", "pra", "para", "se", "por"]);

const sentence = (text: string): string => {
  const trimmed = text.trim();
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
};
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Up to 4 words of a feature for the on-screen heading, without a leading article or a dangling joiner. */
export function featureHeading(feature: string): string {
  const words = feature.replace(/[.!?,;:]/g, "").split(/\s+/).filter(Boolean);
  while (words.length > 1 && ARTICLES.has(words[0]!.toLowerCase())) words.shift();
  const picked = words.slice(0, 4);
  while (picked.length > 1 && (DANGLING.has(picked.at(-1)!.toLowerCase()) || picked.join(" ").length > 28)) picked.pop();
  return picked.join(" ").slice(0, 28);
}

function proofLine(product: AchadosProduct): string {
  const price = product.price;
  if (!price) return "Agora dá uma olhada de perto.";
  const where = price.seenAt ? ` em ${price.seenAt}` : "";
  return `Eu vi por ${price.text}${where}, mas preço muda: confira no link.`;
}

/**
 * Deterministic script for offline runs and `--demo`: every sentence is the owner's own text
 * (hook, features, audience, price as seen) wrapped in fixed connectors, so it cannot invent a claim.
 */
export function buildTemplateScript(product: AchadosProduct): AchadosScript {
  const hook = product.hook ?? `Você já conhece ${lower(product.category)} assim?`;
  const benefits: AchadosScene[] = product.features.slice(0, 3).map((feature, index) => ({
    role: "benefit",
    heading: featureHeading(feature),
    narration: `${LEADS[index]} ${lower(sentence(feature))}`,
    feature: index,
  }));
  const audience = product.audience ? `Achado pra ${lower(product.audience).replace(/[.!?]$/, "")}. ` : "Curtiu esse achado? ";
  return {
    title: hook.slice(0, 70),
    scenes: [
      { role: "hook", heading: "Olha esse achado", narration: sentence(hook) },
      ...benefits,
      { role: "proof", heading: "Olha de perto", narration: proofLine(product) },
      { role: "cta", heading: "Link na descrição", narration: `${audience}O link tá na descrição e no comentário fixado.` },
    ],
  };
}
