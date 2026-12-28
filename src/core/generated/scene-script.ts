import { z } from "zod";
import { isGreeting } from "../achados/achados-honesty.js";
import { similarTitle, type HistoryItem } from "./content-history.js";

const HOOK_MAX_WORDS = 14;

export const SceneScriptBase = z.object({
  title: z.string().trim().min(8).max(70),
  hashtags: z.array(z.string().trim().min(2).max(30)).max(5).default([]),
  /** Question for the comment section, specific to this video. */
  question: z.string().trim().min(10).max(140),
  scenes: z.array(z.object({
    role: z.enum(["hook", "body", "cta"]),
    heading: z.string().trim().min(2).max(26),
    narration: z.string().trim().min(10).max(320),
  })).min(4).max(7),
});
export type SceneScript = z.infer<typeof SceneScriptBase>;

export interface ScriptRules {
  readonly minWords: number;
  readonly maxWords: number;
  /** Every number in the script has to appear here. */
  readonly facts: string;
  readonly history: readonly HistoryItem[];
  /** Rules of one flow, returned as problems in pt-BR. */
  readonly extra?: (text: string, script: SceneScript) => string[];
}

export const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Digits without separators, so "1.2", "1,2" and "1.200"/"1200" compare the same way. */
export const digitsIn = (text: string): Set<string> =>
  new Set([...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0].replace(/[.,]/g, "")));

export function unknownNumbers(text: string, facts: string): string[] {
  const known = digitsIn(facts);
  return [...digitsIn(text)].filter((n) => !known.has(n));
}

const LINKS = [
  /https?:|www\./i,
  /\b[\w-]+\.(?:com|io|dev|org|net|me|ai|gg|ly|xyz|shop|store|site|online|club|icu|vip|cc)\b/i,
  // These endings are also files and methods (install.sh, model.to), so only a path makes them a link.
  /\b[\w-]+\.(?:app|sh|to|co|tv|info|link|live|page|pro|cloud|tech|top|br|ru|cn)\/\w/i,
  // A handle, not a package (@types/node) nor a decorator (@pytest.fixture, @Injectable()).
  /(?<![\w./])@\w{4,}(?!\w|[/(]|\.\w)/,
  /\b(?:curl|wget)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/i,
];

/** Technology names and decorators that only look like a domain or a handle. */
const NOT_LINKS = /(?<![\p{L}\w./@-])(?:socket\.io|(?:asp|ado|vb)\.net)(?![\w/#-]|[.?:]\w)|(?<![\w./])@(?:dataclass|property|override|staticmethod|classmethod|abstractmethod|deprecated|autowired|injectable)(?![\w-]|\.\w)/giu;

/** Text that sends people elsewhere: links, domains, @handles and "download and run" commands. */
export const hasUrl = (text: string): boolean => LINKS.some((link) => link.test(text.replace(NOT_LINKS, "")));

/** Structure, honesty and originality problems of a script; empty = usable. */
export function sceneScriptIssues(script: SceneScript, rules: ScriptRules): string[] {
  const issues: string[] = [];
  const roles = script.scenes.map((s) => s.role);
  if (roles[0] !== "hook" || roles.at(-1) !== "cta" || roles.slice(1, -1).some((r) => r !== "body")) {
    issues.push("ordem das cenas: hook, depois body, e cta só na última");
  }
  const hook = script.scenes[0]!.narration.split(/(?<=[.!?])\s/)[0]!;
  if (isGreeting(hook)) issues.push("o gancho não pode ser saudação");
  if (countWords(hook) > HOOK_MAX_WORDS) issues.push(`a primeira frase tem no máximo ${HOOK_MAX_WORDS} palavras`);
  const words = script.scenes.reduce((sum, s) => sum + countWords(s.narration), 0);
  if (words < rules.minWords || words > rules.maxWords) issues.push(`narração com ${words} palavras (use ${rules.minWords}-${rules.maxWords})`);
  const text = [script.title, script.question, ...script.scenes.flatMap((s) => [s.heading, s.narration])].join("\n");
  const invented = unknownNumbers(text, rules.facts);
  if (invented.length > 0) issues.push(`números que não estão nos fatos: ${invented.join(", ")}`);
  if (hasUrl(text)) issues.push("não escreva links nem domínios");
  const repeated = similarTitle(script.title, rules.history);
  if (repeated) issues.push(`título parecido demais com um vídeo recente: "${repeated}"`);
  return [...issues, ...(rules.extra?.(text, script) ?? [])];
}

export function sceneScriptSchema(rules: ScriptRules) {
  return SceneScriptBase.superRefine((script, ctx) => {
    for (const message of sceneScriptIssues(script, rules)) ctx.addIssue({ code: "custom", message });
  });
}

/** Format instructions shared by every flow that writes scenes. */
export const sceneScriptFormat = (rules: Pick<ScriptRules, "minWords" | "maxWords" | "history">): string => [
  `Cenas: 5 a 7. A primeira tem role "hook", a última "cta", as do meio "body". Narração somada: ${rules.minWords} a ${rules.maxWords} palavras.`,
  `Gancho: a primeira frase tem até ${HOOK_MAX_WORDS} palavras e traz um problema, uma surpresa ou uma pergunta concreta. Nunca saudação, nunca "neste vídeo".`,
  "Dê uma opinião própria: por que isso importa, para quem serve e um limite ou cuidado. Não leia a fonte em voz alta.",
  "Nenhum número que não esteja nos fatos. Sem links, sem emojis, sem hashtags na narração. Frases curtas, fáceis de falar.",
  '"heading": até 4 palavras e 26 caracteres. "title": até 70 caracteres, específico. "question": pergunta para os comentários ligada ao assunto.',
  rules.history.length > 0 ? `Títulos recentes do canal (não repita a ideia nem a fórmula):\n${rules.history.slice(0, 12).map((h) => `- ${h.title}`).join("\n")}` : "",
  'Formato: {"title": string, "hashtags": string[], "question": string, "scenes": [{"role": "hook"|"body"|"cta", "heading": string, "narration": string}]}',
].filter(Boolean).join("\n");
