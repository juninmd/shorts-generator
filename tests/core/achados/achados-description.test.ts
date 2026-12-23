import { describe, expect, it } from "vitest";
import { buildAchadosCopy } from "../../../src/core/achados/achados-description.js";
import { AFFILIATE_DISCLOSURE, AMAZON_DISCLOSURE } from "../../../src/core/affiliate-links.js";
import { product, script } from "./achados-fixture.js";

describe("achados description", () => {
  it("opens with the disclosure and the link, then the features and hashtags", () => {
    const copy = buildAchadosCopy(product(), script());
    const lines = copy.description.split("\n");
    expect(lines[0]).toBe(AFFILIATE_DISCLOSURE);
    expect(lines[1]).toBe("🛒 Garrafa térmica de teste → https://exemplo.com/produto-demo");
    expect(copy.description).toContain("• cabe no porta-copo do carro");
    expect(copy.description).toContain("#achados #achadinhos #cozinha #shorts");
    expect(copy.description).not.toContain("Preço");
    expect(copy.description).not.toContain(AMAZON_DISCLOSURE);
    expect(copy.title).toBe("Seu café esfria antes da reunião? #achados");
    expect(copy.pinnedComment).toBe("🛒 Garrafa térmica de teste → https://exemplo.com/produto-demo\nPublicidade · link de afiliado.");
  });

  it("adds the Amazon sentence and the price exactly as seen", () => {
    const copy = buildAchadosCopy(product({
      affiliateUrl: "https://amzn.to/abc", price: { text: "R$ 49,90", seenAt: "loja X", seenOn: "01/12" },
    }), script());
    expect(copy.description.split("\n")[2]).toBe(AMAZON_DISCLOSURE);
    expect(copy.description).toContain("💰 Preço que eu vi: R$ 49,90 em loja X (01/12). Preço muda: confira no link.");
    expect(buildAchadosCopy(product({ price: { text: "R$ 5" } }), script()).description).toContain("Preço que eu vi: R$ 5. Preço");
  });

  it("fits YouTube's byte limit by cutting the body, never the disclosure", () => {
    const features = Array.from({ length: 6 }, () => "ç".repeat(1000));
    const copy = buildAchadosCopy(product({ features, category: "!!" }), { ...script(), title: "x".repeat(120) });
    expect(Buffer.byteLength(copy.description, "utf8")).toBeLessThanOrEqual(5000);
    expect(copy.description.startsWith(AFFILIATE_DISCLOSURE)).toBe(true);
    expect(copy.title).toHaveLength(100);
    expect(copy.description).not.toContain("# ");
  });
});
