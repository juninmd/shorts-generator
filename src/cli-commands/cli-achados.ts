import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../core/config.js";
import { logger } from "../core/logger.js";
import { pickBackgroundMusic } from "../core/audio-ducking.js";
import { parseAchadosProduct, type AchadosProduct } from "../core/achados/achados-product.js";
import { buildDemoProduct } from "../core/achados/achados-demo.js";
import { runAchadosPipeline } from "../core/achados/achados-pipeline.js";

export const ACHADOS_USAGE = "Usage: bun run cli generate:achados --demo | --product <produto.json> [--template]";

/**
 * `generate:achados --product produto.json` — shopping-find short for an affiliate link: LLM script
 * held to the owner's facts (template fallback), product photos/clips, karaoke captions, ducked
 * music, an on-screen "Publicidade · link de afiliado" badge and a `.publish.json` with the
 * description. `--demo` renders a fictional product offline; `--template` skips the LLM. Never uploads.
 */
export async function runAchadosCommand(args: string[]): Promise<void> {
  const config = loadConfig();
  const productIndex = args.indexOf("--product");
  const isDemo = args.includes("--demo");

  let product: AchadosProduct;
  if (isDemo) {
    product = await buildDemoProduct(path.join(config.tempDir, "achados-demo-media"));
  } else if (productIndex !== -1 && args[productIndex + 1]) {
    const file = path.resolve(args[productIndex + 1]!);
    product = parseAchadosProduct(JSON.parse(fs.readFileSync(file, "utf-8")), path.dirname(file));
  } else {
    console.log(ACHADOS_USAGE);
    process.exit(1);
  }

  const result = await runAchadosPipeline(product, config, {
    ttsVoice: process.env.COMIC_TTS_VOICE || "pt-BR-AntonioNeural",
    useLlm: !isDemo && !args.includes("--template"),
    musicPath: pickBackgroundMusic() ?? undefined,
    watermarkText: process.env.COMIC_WATERMARK_TEXT || undefined,
  });

  logger.info(result, "generate:achados completed");
  console.log(`Short gerado: ${result.outputPath} (${result.durationSec.toFixed(1)}s, ${result.chapters} cenas, roteiro: ${result.scriptSource})`);
  console.log(`Título, descrição e comentário fixado: ${result.copyPath}`);
}
