import { z } from "zod";
import type { AchadosProduct } from "./achados-product.js";
import { productFacts } from "./achados-product.js";
import { honestyIssues, isGreeting } from "./achados-honesty.js";

export const SCENE_ROLES = ["hook", "benefit", "proof", "cta"] as const;
export type SceneRole = (typeof SCENE_ROLES)[number];

/** 20-35 s of speech at ~2.6 words/s. */
export const MIN_WORDS = 45;
export const MAX_WORDS = 90;
const HOOK_MAX_WORDS = 9;

const SceneSchema = z.object({
  role: z.enum(SCENE_ROLES),
  /** On-screen heading: up to 4 words. */
  heading: z.string().trim().min(1).max(28).refine((h) => h.split(/\s+/).length <= 4, "heading: até 4 palavras"),
  narration: z.string().trim().min(2).max(260),
  /** Benefit scenes cite the index of the owner's feature they come from. */
  feature: z.number().int().min(0).optional(),
});

export const AchadosScriptBase = z.object({
  title: z.string().trim().min(3).max(70),
  scenes: z.array(SceneSchema).min(5).max(6),
});

export type AchadosScene = z.infer<typeof SceneSchema>;
export type AchadosScript = z.infer<typeof AchadosScriptBase>;

const ORDER: readonly SceneRole[] = ["hook", "benefit", "proof", "cta"];
const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Structural and honesty problems of a script for this product; empty = valid. */
export function scriptIssues(script: AchadosScript, product: AchadosProduct): string[] {
  const issues: string[] = [];
  const roles = script.scenes.map((s) => s.role);
  const ranks = roles.map((r) => ORDER.indexOf(r));
  const benefits = script.scenes.filter((s) => s.role === "benefit");
  const ordered = ranks.every((r, i) => i === 0 || r >= ranks[i - 1]!);
  const once = (role: SceneRole) => roles.filter((r) => r === role).length === 1;
  if (!ordered || roles[0] !== "hook" || roles.at(-1) !== "cta" || !once("hook") || !once("proof") || !once("cta")) {
    issues.push("ordem das cenas deve ser hook → 2-3 benefit → proof → cta");
  }
  if (benefits.length < 2 || benefits.length > 3) issues.push("use 2 ou 3 cenas de benefício");
  const cited = benefits.map((b) => b.feature);
  if (cited.some((f) => f === undefined || f >= product.features.length) || new Set(cited).size !== cited.length) {
    issues.push("cada benefício cita um índice de feature diferente e existente");
  }
  const hook = script.scenes[0]!.narration;
  if (isGreeting(hook)) issues.push("o gancho não pode ser saudação");
  if (wordCount(hook) > HOOK_MAX_WORDS) issues.push(`o gancho tem no máximo ${HOOK_MAX_WORDS} palavras (2 s)`);
  if (!/link/i.test(script.scenes.at(-1)!.narration)) issues.push('o CTA deve falar do "link"');
  const words = script.scenes.reduce((sum, s) => sum + wordCount(s.narration), 0);
  if (words < MIN_WORDS || words > MAX_WORDS) issues.push(`narração com ${words} palavras (use ${MIN_WORDS}-${MAX_WORDS})`);
  const text = [script.title, ...script.scenes.flatMap((s) => [s.heading, s.narration])].join("\n");
  issues.push(...honestyIssues(text, productFacts(product), Boolean(product.price)));
  return issues;
}

/** zod schema bound to one product: the LLM output is rejected (and retried) on any issue. */
export function buildAchadosScriptSchema(product: AchadosProduct) {
  return AchadosScriptBase.superRefine((script, ctx) => {
    for (const message of scriptIssues(script, product)) ctx.addIssue({ code: "custom", message });
  });
}
