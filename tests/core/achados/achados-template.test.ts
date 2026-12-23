import { describe, expect, it } from "vitest";
import { buildTemplateScript, featureHeading } from "../../../src/core/achados/achados-template.js";
import { scriptIssues } from "../../../src/core/achados/achados-script.js";
import { DEMO_PRODUCT } from "../../../src/core/achados/achados-demo.js";
import { product } from "./achados-fixture.js";

describe("achados template script", () => {
  it("builds headings from features without articles or dangling joiners", () => {
    expect(featureHeading("o ímã solta o cabo com um puxão")).toBe("ímã solta o cabo");
    expect(featureHeading("cola na mesa e sai sem marca.")).toBe("cola na mesa");
    expect(featureHeading("a")).toBe("a");
    expect(featureHeading("extraordinariamente confortável inacreditavelmente leve")).toBe("extraordinariamente");
  });

  it("turns the demo product into a script that passes the honesty and structure gate", () => {
    const demo = { ...DEMO_PRODUCT, media: ["/m/a.png"] };
    const s = buildTemplateScript(demo);
    expect(scriptIssues(s, demo)).toEqual([]);
    expect(s.title).toBe(DEMO_PRODUCT.hook);
    expect(s.scenes.map((x) => x.role)).toEqual(["hook", "benefit", "benefit", "benefit", "proof", "cta"]);
    expect(s.scenes[4]!.narration).toBe("Eu vi por R$ 29,90 em uma loja de exemplo, mas preço muda: confira no link.");
    expect(s.scenes[5]!.narration).toMatch(/^Achado pra quem vive caçando o carregador atrás da mesa\. O link/);
  });

  it("falls back to a category question, no price line and a generic CTA", () => {
    const s = buildTemplateScript(product({ features: ["Mantém o café quente.", "cabe no carro"], price: { text: "R$ 10" } }));
    expect(s.scenes[0]!.narration).toBe("Você já conhece cozinha assim?");
    expect(s.scenes[1]!.narration).toBe("Primeiro: mantém o café quente.");
    expect(s.scenes).toHaveLength(5);
    expect(s.scenes[3]!.narration).toBe("Eu vi por R$ 10, mas preço muda: confira no link.");
    const noPrice = buildTemplateScript(product());
    expect(noPrice.scenes[4]!.narration).toBe("Agora dá uma olhada de perto.");
    expect(noPrice.scenes[5]!.narration).toBe("Curtiu esse achado? O link tá na descrição e no comentário fixado.");
  });
});
