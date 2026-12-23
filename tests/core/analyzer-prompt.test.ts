import { describe, expect, it } from "vitest";
import { buildAnalysisPrompt } from "../../src/core/analyzer-prompt.js";

describe("analyzer professional prompt", () => {
  it("forces full-transcript coverage and literal hook/payoff evidence", () => {
    const prompt = buildAnalysisPrompt(
      "[0.00-5.00] início\n[60.00-65.00] fim forte",
      "Título",
      "Canal",
      1,
      6,
      15,
      59,
    );

    expect(prompt).toContain("VARREDURA COMPLETA");
    expect(prompt).toContain("terço final");
    expect(prompt).toContain('"hookText"');
    expect(prompt).toContain('"payoffText"');
    expect(prompt).toContain("copiadas literalmente");
  });

  it("asks for a short, grounded on-screen hook line and a 20-40s ideal length", () => {
    const prompt = buildAnalysisPrompt("[0.00-5.00] início", "Título", "Canal", 0, 3, 15, 59);
    expect(prompt).toContain('"hookLine"');
    expect(prompt).toContain("até 7 palavras");
    expect(prompt).toContain("nunca invente fato");
    expect(prompt).toContain("preserve o sentido de quem fala");
    expect(prompt).toContain("Ideal: 20-40s");
    expect(prompt).toContain("permitido: 15-59s");
    expect(prompt).not.toContain("30-45s");
  });
});
