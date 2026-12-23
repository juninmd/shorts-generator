import { describe, expect, it, vi } from "vitest";
import { buildAchadosPrompt, factSheet, generateAchadosScript } from "../../../src/core/achados/achados-llm.js";
import { generateJsonObject } from "../../../src/core/generate-json.js";
import { product, script } from "./achados-fixture.js";

vi.mock("../../../src/core/generate-json.js", () => ({ generateJsonObject: vi.fn() }));
vi.mock("../../../src/core/ai-provider.js", () => ({ createModel: vi.fn(() => "model") }));

describe("achados LLM script", () => {
  it("numbers the features and states when there is no price", () => {
    const sheet = factSheet(product());
    expect(sheet).toContain("[0] mantém o café quente por 6 horas");
    expect(sheet).toContain("[2] tampa abre com uma mão");
    expect(sheet).toContain("Preço: NÃO informado");
    expect(sheet).not.toContain("Para quem");
  });

  it("includes price as seen, audience and the owner's hook", () => {
    const sheet = factSheet(product({ price: { text: "R$ 49", seenAt: "loja X", seenOn: "01/12" }, audience: "quem dirige", hook: "Café frio?" }));
    expect(sheet).toContain("Preço visto pelo dono: R$ 49 em loja X (01/12)");
    expect(sheet).toContain("Para quem: quem dirige");
    expect(sheet).toContain("Gancho sugerido pelo dono: Café frio?");
    expect(factSheet(product({ price: { text: "R$ 49" } }))).toContain("Preço visto pelo dono: R$ 49\n");
  });

  it("asks for the structure under strict honesty rules", () => {
    const prompt = buildAchadosPrompt(product());
    for (const part of ["Nunca uma saudação", "Não invente avaliações", "Sem desconto", "link na descrição", "45 a 90 palavras"]) {
      expect(prompt).toContain(part);
    }
  });

  it("validates the reply with a schema bound to the product", async () => {
    vi.mocked(generateJsonObject).mockResolvedValue(script());
    const result = await generateAchadosScript(product(), { aiModel: "m", litellmApiKey: "k", litellmBaseUrl: "u" });
    expect(result.title).toBe("Seu café esfria antes da reunião?");
    const options = vi.mocked(generateJsonObject).mock.calls[0]![0];
    expect(options.model).toBe("model");
    expect(options.schema.safeParse(script()).success).toBe(true);
    const lying = script();
    lying.scenes[1]!.narration += " Mais vendido do Brasil.";
    expect(options.schema.safeParse(lying).success).toBe(false);
  });
});
