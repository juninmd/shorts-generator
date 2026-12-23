import { describe, expect, it } from "vitest";
import { buildAchadosScriptSchema, scriptIssues } from "../../../src/core/achados/achados-script.js";
import { product, script } from "./achados-fixture.js";

describe("achados script checks", () => {
  it("accepts a well-formed, honest script", () => {
    expect(scriptIssues(script(), product())).toEqual([]);
    expect(buildAchadosScriptSchema(product()).parse(script()).title).toBe("Seu café esfria antes da reunião?");
  });

  it("rejects a wrong scene order and repeated roles", () => {
    const s = script();
    s.scenes = [s.scenes[1]!, s.scenes[0]!, ...s.scenes.slice(2)];
    expect(scriptIssues(s, product())).toContain("ordem das cenas deve ser hook → 2-3 benefit → proof → cta");
    const twoCta = script();
    twoCta.scenes[4] = { ...twoCta.scenes[5]! };
    expect(scriptIssues(twoCta, product())).toContain("ordem das cenas deve ser hook → 2-3 benefit → proof → cta");
  });

  it("needs 2-3 benefits, each citing a distinct, existing feature", () => {
    const one = script();
    one.scenes.splice(2, 2);
    expect(scriptIssues(one, product())).toContain("use 2 ou 3 cenas de benefício");
    for (const feature of [undefined, 9, 0]) {
      const s = script();
      s.scenes[2] = { ...s.scenes[2]!, feature };
      expect(scriptIssues(s, product())).toContain("cada benefício cita um índice de feature diferente e existente");
    }
  });

  it("checks the hook, the CTA and the length", () => {
    const s = script();
    s.scenes[0] = { ...s.scenes[0]!, narration: "Oi gente, hoje eu trouxe um achado muito legal pra vocês" };
    s.scenes[5] = { ...s.scenes[5]!, narration: "Corre lá e confere." };
    const issues = scriptIssues(s, product());
    expect(issues).toContain("o gancho não pode ser saudação");
    expect(issues).toContain("o gancho tem no máximo 9 palavras (2 s)");
    expect(issues).toContain('o CTA deve falar do "link"');
    expect(issues).toContain('alegação "Corre" não foi informada pelo dono');
    const short = script();
    short.scenes = short.scenes.map((scene) => ({ ...scene, narration: scene.role === "cta" ? "Link aqui." : "Curto." }));
    expect(scriptIssues(short, product()).some((i) => i.startsWith("narração com"))).toBe(true);
  });

  it("schema reports every issue and caps headings at 4 words", () => {
    const s = script();
    s.scenes[1] = { ...s.scenes[1]!, narration: `${s.scenes[1]!.narration} Custa R$ 20.` };
    const result = buildAchadosScriptSchema(product()).safeParse(s);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error!.issues)).toContain("fala de preço sem preço informado");
    const long = script();
    long.scenes[0] = { ...long.scenes[0]!, heading: "um dois três quatro cinco" };
    expect(buildAchadosScriptSchema(product()).safeParse(long).success).toBe(false);
  });
});
