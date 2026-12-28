import type { SceneScript } from "../../../src/core/generated/scene-script.js";
import type { FlowContext } from "../../../src/core/generated/flow-types.js";
import { emptyHistory } from "../../../src/core/generated/content-history.js";

export const sceneScript = (): SceneScript => ({
  title: "A barra nova do sistema", hashtags: ["rust"], question: "Você trocaria a sua barra?",
  scenes: [
    { role: "hook", heading: "Adeus?", narration: "Essa barra te atrapalha? Então olha isso." },
    { role: "body", heading: "O projeto", narration: "Ele troca a barra por outra mais leve." },
    { role: "body", heading: "O cuidado", narration: "Mas o projeto ainda é bem novo." },
    { role: "cta", heading: "Link", narration: "O link está na descrição do vídeo." },
  ],
});

export const context = (over: Partial<FlowContext> = {}): FlowContext => ({
  config: { outputDir: "/out", tempDir: "/tmp/x", verticalWidth: 1080, verticalHeight: 1920, watermarkText: "" } as never,
  history: emptyHistory,
  write: (async () => { throw new Error("no writer"); }) as never,
  now: new Date("2026-12-28T12:00:00Z"),
  ...over,
});
