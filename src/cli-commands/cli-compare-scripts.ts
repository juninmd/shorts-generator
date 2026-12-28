import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../core/config.js";
import { comparisonSheets, compareWriters } from "../core/generated/compare-writers.js";
import { litellmWriter, opencodeWriter } from "../core/generated/script-writer.js";

const DEFAULT_COUNT = 10;
const MAX_COUNT = 30;

/** `compare:scripts [quantidade]` — the same requests to LiteLLM and opencode, to judge blind. No video, no upload. */
export async function runCompareScripts([, count]: string[]): Promise<void> {
  const total = count === undefined ? DEFAULT_COUNT : Number(count);
  if (!Number.isInteger(total) || total < 1 || total > MAX_COUNT) throw new Error(`Usage: bun run cli compare:scripts [1-${MAX_COUNT}]`);
  const config = loadConfig();
  const compared = await compareWriters({ config, now: new Date() }, { litellm: litellmWriter(config), opencode: opencodeWriter(config) }, total);
  const { sheet, key } = comparisonSheets(compared);
  const dir = path.join(config.outputDir, "compare-scripts");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "roteiros.md"), sheet);
  fs.writeFileSync(path.join(dir, "gabarito.md"), key);
  console.log(`Compare em ${path.join(dir, "roteiros.md")}; o gabarito está em gabarito.md`);
}
