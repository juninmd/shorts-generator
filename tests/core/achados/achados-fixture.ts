import type { AchadosProduct } from "../../../src/core/achados/achados-product.js";
import type { AchadosScript } from "../../../src/core/achados/achados-script.js";

export const product = (overrides: Partial<AchadosProduct> = {}): AchadosProduct => ({
  name: "Garrafa térmica de teste",
  category: "Cozinha",
  affiliateUrl: "https://exemplo.com/produto-demo",
  media: ["/m/a.png", "/m/b.jpg"],
  features: ["mantém o café quente por 6 horas", "cabe no porta-copo do carro", "tampa abre com uma mão"],
  ...overrides,
});

const filler = "e isso ajuda bastante na correria de todo santo dia em casa";

/** A valid script for `product()` (6 scenes, ~60 words). */
export const script = (): AchadosScript => ({
  title: "Seu café esfria antes da reunião?",
  scenes: [
    { role: "hook", heading: "Café frio?", narration: "Seu café esfria antes da reunião?" },
    { role: "benefit", heading: "Quente por horas", narration: `Ela mantém o café quente por 6 horas, ${filler}.`, feature: 0 },
    { role: "benefit", heading: "Cabe no carro", narration: `Cabe no porta-copo do carro, ${filler}.`, feature: 1 },
    { role: "benefit", heading: "Uma mão só", narration: `A tampa abre com uma mão, ${filler}.`, feature: 2 },
    { role: "proof", heading: "Olha de perto", narration: "Olha ela de perto nas imagens." },
    { role: "cta", heading: "Link na descrição", narration: "O link tá na descrição e no comentário fixado." },
  ],
});
