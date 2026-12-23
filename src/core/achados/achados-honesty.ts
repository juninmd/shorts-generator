/**
 * Honesty gate for an "achados" script: every number, price and sales claim must already be
 * in what the owner supplied. Pure functions, so the LLM output and the template share it.
 */

const SPELLED: Record<string, string> = {
  dois: "2", duas: "2", "três": "3", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7",
  oito: "8", nove: "9", dez: "10", vinte: "20", trinta: "30", cem: "100", mil: "1000",
  metade: "metade", dobro: "dobro", triplo: "triplo",
};

/** Sales pressure and social proof that only count when the owner wrote them. */
const CLAIMS: readonly RegExp[] = [
  /descont\w*/i, /promo[çc][ãa]o/i, /\boferta\w*/i, /s[óo] hoje/i, /[úu]ltimas? unidades?/i, /\bcorre\b/i,
  /esgot\w*/i, /\bestoque\b/i, /frete gr[áa]tis/i, /\bcupo[mn]s?\b/i, /avalia[çc](?:[ãa]o|[õo]es)/i,
  /\bestrelas?\b/i, /depoimento\w*/i, /\bclientes?\b/i, /garanti\w*/i, /mais vendid\w*/i, /melhor do mundo/i,
  /\bn[ºo°] ?1\b/i, /\bnúmero um\b/i, /\bviral\w*\b/i, /\btodo mundo\b/i, /\bbarat[íi]ssim\w*/i,
];

const norm = (text: string): string => text.normalize("NFC").toLowerCase();

/** Digit groups ("29,90", "3", "1.000") plus spelled-out quantities mapped to digits. */
export function numbersIn(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of norm(text).matchAll(/\d+(?:[.,]\d+)*/g)) found.add(m[0].replace(/\./g, ""));
  for (const word of norm(text).split(/[^\p{L}]+/u)) {
    const digit = SPELLED[word];
    if (digit) found.add(digit);
  }
  return found;
}

/** Problems found in `text` against the owner's `facts`; empty means it may ship. */
export function honestyIssues(text: string, facts: string, hasPrice: boolean): string[] {
  const allowed = numbersIn(facts);
  const issues: string[] = [];
  for (const n of numbersIn(text)) {
    if (!allowed.has(n)) issues.push(`número/quantidade "${n}" não está nos dados do produto`);
  }
  if (!hasPrice && /r\$|reais|pre[çc]o|\bcust(?:a|o|ou)\b/i.test(text)) {
    issues.push("fala de preço sem preço informado");
  }
  for (const claim of CLAIMS) {
    const hit = text.match(claim);
    if (hit && !claim.test(facts)) issues.push(`alegação "${hit[0]}" não foi informada pelo dono`);
  }
  return issues;
}

const GREETING = /^(ol[áa]|oi|fala\b|e a[íi]|bom dia|boa (tarde|noite)|salve|tudo bem)/i;

/** The first line must be a problem or a surprise, never a greeting. */
export const isGreeting = (line: string): boolean => GREETING.test(line.trim());
