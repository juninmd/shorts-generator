import { describe, expect, it } from "vitest";
import path from "node:path";
import { mediaKind, parseAchadosProduct, productFacts } from "../../../src/core/achados/achados-product.js";
import { product } from "./achados-fixture.js";

const raw = {
  name: "Garrafa", category: "Cozinha", affiliateUrl: "https://exemplo.com/produto-demo",
  media: ["fotos/a.jpg", "/abs/b.mp4"], features: ["mantém quente", "cabe no carro"],
};

describe("achados product", () => {
  it("classifies media by extension", () => {
    expect(mediaKind("a.PNG")).toBe("photo");
    expect(mediaKind("a.webp")).toBe("photo");
    expect(mediaKind("a.MOV")).toBe("clip");
    expect(mediaKind("a.gif")).toBeNull();
  });

  it("resolves media against the JSON folder and keeps absolute paths", () => {
    const parsed = parseAchadosProduct(raw, "/data/produto");
    expect(parsed.media).toEqual([path.resolve("/data/produto", "fotos/a.jpg"), path.resolve("/abs/b.mp4")]);
    expect(parsed.price).toBeUndefined();
  });

  it("rejects unknown media, too few features, a non-http link and an unsafe id", () => {
    expect(() => parseAchadosProduct({ ...raw, media: ["a.gif"] }, "/d")).toThrow(/mídia/);
    expect(() => parseAchadosProduct({ ...raw, features: ["só uma"] }, "/d")).toThrow();
    expect(() => parseAchadosProduct({ ...raw, affiliateUrl: "ftp://x.com/a" }, "/d")).toThrow(/http/);
    expect(() => parseAchadosProduct({ ...raw, id: "../x" }, "/d")).toThrow();
  });

  it("collects every owner-supplied text as the facts", () => {
    const facts = productFacts(product({
      audience: "quem acorda cedo", hook: "Café frio de novo?",
      price: { text: "R$ 49,90", seenAt: "loja X", seenOn: "01/12" },
    }));
    for (const part of ["Garrafa térmica", "Cozinha", "quem acorda cedo", "Café frio", "R$ 49,90", "loja X", "01/12", "6 horas"]) {
      expect(facts).toContain(part);
    }
    expect(productFacts(product())).not.toContain("undefined");
  });
});
