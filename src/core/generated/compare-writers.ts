import { devFlow } from "../dev-channel/dev-flow.js";
import { emptyHistory, type HistoryItem } from "./content-history.js";
import type { FlowContext } from "./flow-types.js";
import type { ScriptWriter } from "./script-writer.js";

type Engine = "litellm" | "opencode";
type Attempt = { readonly text: string } | { readonly error: string };

export interface ComparedScript {
  readonly prompt: string;
  /** Which engine is behind A; the reader must not know it before choosing. */
  readonly a: Engine;
  readonly results: Record<Engine, Attempt>;
}

/** Stops a flow right after the script, before any voice or video is made. */
class ScriptOnly extends Error {}

async function attempt(writer: ScriptWriter, request: Parameters<ScriptWriter>[0]): Promise<Attempt & { title?: string }> {
  try {
    const { script } = await writer(request);
    return { text: JSON.stringify(script, null, 2), title: (script as { title: string }).title };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** Gives both engines the same request, `count` times; each result feeds the history so subjects do not repeat. */
export async function compareWriters(
  base: Pick<FlowContext, "config" | "now">,
  writers: Record<Engine, ScriptWriter>,
  count: number,
  random: () => number = Math.random,
): Promise<ComparedScript[]> {
  const compared: ComparedScript[] = [];
  const history: HistoryItem[] = [];
  for (let i = 0; i < count; i++) {
    const write: ScriptWriter = async (request) => {
      const [litellm, opencode] = [await attempt(writers.litellm, request), await attempt(writers.opencode, request)];
      compared.push({ prompt: request.prompt, a: random() < 0.5 ? "litellm" : "opencode", results: { litellm, opencode } });
      for (const title of [litellm.title, opencode.title]) {
        if (title) history.unshift({ flow: "dev:practice", key: `${i}`, title, createdAt: base.now.toISOString() });
      }
      throw new ScriptOnly();
    };
    await devFlow.run({ ...base, write, format: "practice", history: { ...emptyHistory, recent: async () => history } }).catch((error) => {
      if (!(error instanceof ScriptOnly)) throw error;
    });
  }
  return compared;
}

const show = (result: Attempt) => ("error" in result ? `FALHOU: ${result.error}` : `\`\`\`json\n${result.text}\n\`\`\``);
const other = (engine: Engine): Engine => (engine === "litellm" ? "opencode" : "litellm");

/** The sheet to judge blind, and the key that says who wrote what. */
export function comparisonSheets(compared: readonly ComparedScript[]): { sheet: string; key: string } {
  const sheet = compared.map(({ a, results }, i) =>
    `## Roteiro ${i + 1}\n\n### A\n\n${show(results[a])}\n\n### B\n\n${show(results[other(a)])}\n\nMelhor: [ ] A  [ ] B  [ ] empate\n`).join("\n");
  const key = compared.map(({ a }, i) => `${i + 1}. A = ${a}, B = ${other(a)}`).join("\n");
  return { sheet: `# Comparação às cegas\n\nEscolha sem abrir o gabarito.\n\n${sheet}`, key: `${key}\n` };
}
