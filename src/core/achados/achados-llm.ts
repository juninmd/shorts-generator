import type { PipelineConfig } from "../../types.js";
import { createModel } from "../ai-provider.js";
import { generateJsonObject } from "../generate-json.js";
import type { AchadosProduct } from "./achados-product.js";
import { buildAchadosScriptSchema, MAX_WORDS, MIN_WORDS, type AchadosScript } from "./achados-script.js";

/** The owner's data as a numbered fact sheet: benefits must cite these indices. */
export function factSheet(product: AchadosProduct): string {
  const price = product.price
    ? `Preço visto pelo dono: ${product.price.text}${product.price.seenAt ? ` em ${product.price.seenAt}` : ""}${product.price.seenOn ? ` (${product.price.seenOn})` : ""}`
    : "Preço: NÃO informado (não fale de preço, valor nem custo)";
  return [
    `Produto: ${product.name}`,
    `Categoria: ${product.category}`,
    product.audience ? `Para quem: ${product.audience}` : "",
    product.hook ? `Gancho sugerido pelo dono: ${product.hook}` : "",
    price,
    "Features reais (únicas fontes de benefício):",
    ...product.features.map((f, i) => `[${i}] ${f}`),
  ].filter(Boolean).join("\n");
}

export const HONESTY_RULES = [
  "Regras de honestidade (obrigatórias; o roteiro é rejeitado se quebrar qualquer uma):",
  "- Use SOMENTE os fatos acima. Não invente avaliações, depoimentos, notas, estrelas, número de clientes nem vendas.",
  "- Nenhum número, quantidade, medida ou preço que não esteja escrito acima. Sem preço informado, não fale de preço.",
  "- Sem desconto, promoção, cupom, frete grátis, estoque acabando, 'só hoje', 'corre' ou qualquer urgência.",
  "- Sem superlativos de mercado ('o melhor', 'mais vendido', 'viral') e sem promessas de resultado ou garantia.",
].join("\n");

/** Prompt for a 20-35 s "achados" short: hook → 2-3 benefits → proof → CTA. */
export function buildAchadosPrompt(product: AchadosProduct): string {
  return [
    "Escreva o roteiro de um YouTube Short de achados de compras, narrado em pt-BR, sem apresentador.",
    factSheet(product),
    "",
    HONESTY_RULES,
    "",
    "Estrutura (5 ou 6 cenas, nesta ordem):",
    "1. hook: até 9 palavras, um problema do dia a dia ou um uso surpreendente. Nunca uma saudação.",
    '2. benefit (2 ou 3 cenas): cada uma traduz UMA feature em benefício concreto e cita seu índice em "feature".',
    "3. proof: convida a olhar o produto nas imagens (fotos/vídeo) e, se houver, diz o preço visto e que preço muda.",
    '4. cta: uma frase com a palavra "link" dizendo onde ele está: "link na descrição" e/ou "comentário fixado".',
    `Narração somada: ${MIN_WORDS} a ${MAX_WORDS} palavras. Tom de amigo indicando, frases curtas, sem emojis nem hashtags.`,
    '"heading" de cada cena: até 4 palavras para aparecer na tela. "title": a frase do gancho, até 70 caracteres.',
    'Formato: {"title": string, "scenes": [{"role": "hook"|"benefit"|"proof"|"cta", "heading": string, "narration": string, "feature"?: number}]}',
  ].join("\n");
}

/** LLM script validated against the product: invented numbers or claims are rejected and retried. */
export async function generateAchadosScript(
  product: AchadosProduct,
  config: Pick<PipelineConfig, "aiModel" | "litellmApiKey" | "litellmBaseUrl">,
): Promise<AchadosScript> {
  return generateJsonObject<AchadosScript>({
    model: createModel(config as PipelineConfig),
    schema: buildAchadosScriptSchema(product),
    temperature: 0.6,
    maxRetries: 2,
    prompt: buildAchadosPrompt(product),
  });
}
