import { describe, expect, it } from "vitest";
import { honestyIssues, isGreeting, numbersIn } from "../../../src/core/achados/achados-honesty.js";

describe("achados honesty gate", () => {
  it("extracts digit groups and spelled quantities", () => {
    expect([...numbersIn("R$ 1.299,90 e 3 cabos, dois anos, metade")]).toEqual(["1299,90", "3", "2", "metade"]);
  });

  it("accepts numbers and claims the owner wrote", () => {
    const facts = "segura 3 cabos\nfrete grátis informado pela loja\nR$ 29,90";
    expect(honestyIssues("Segura três cabos, R$ 29,90, frete grátis.", facts, true)).toEqual([]);
  });

  it("flags invented numbers, prices and sales claims", () => {
    const issues = honestyIssues("Mais vendido, 5 estrelas, 50% de desconto, só hoje! Custa R$ 10.", "segura cabos", false);
    expect(issues).toEqual(expect.arrayContaining([
      expect.stringContaining('"5"'), expect.stringContaining('"50"'), expect.stringContaining('"10"'),
      "fala de preço sem preço informado",
      expect.stringContaining("Mais vendido"), expect.stringContaining("estrelas"),
      expect.stringContaining("desconto"), expect.stringContaining("só hoje"),
    ]));
  });

  it("allows price talk only when a price was supplied", () => {
    expect(honestyIssues("O preço muda.", "x", true)).toEqual([]);
    expect(honestyIssues("O preço muda.", "x", false)).toEqual(["fala de preço sem preço informado"]);
  });

  it("spots greetings", () => {
    expect(isGreeting(" Fala galera, olha isso")).toBe(true);
    expect(isGreeting("Olá!")).toBe(true);
    expect(isGreeting("Seu cabo vive embolado?")).toBe(false);
  });
});
