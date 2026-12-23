import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import type { PipelineConfig, ShortClip } from "../../types.js";
import type { ComicShortResult } from "../comic/comic-types.js";
import { runComicPipeline } from "../comic/comic-pipeline.js";
import { loadBrandTemplate, type BrandTemplate } from "../brand-template.js";
import { generateASSSubtitles } from "../subtitle.js";
import { resolveSubtitleStyle } from "../subtitle-format.js";
import { logger } from "../logger.js";
import type { AchadosProduct } from "./achados-product.js";
import { scriptIssues, type AchadosScript } from "./achados-script.js";
import { generateAchadosScript } from "./achados-llm.js";
import { buildTemplateScript } from "./achados-template.js";
import { buildAchadosBook } from "./achados-media.js";
import { disclosureEvents, headingEvents } from "./achados-overlays.js";
import { buildAchadosCopy } from "./achados-description.js";

export type ScriptSource = "llm" | "template";

export interface AchadosOptions {
  ttsVoice: string;
  /** false = deterministic template (offline, `--demo`, `--template`). */
  useLlm: boolean;
  musicPath?: string;
  watermarkText?: string;
}

export interface AchadosResult extends ComicShortResult {
  copyPath: string;
  scriptSource: ScriptSource;
}

/** LLM script when asked (validated, retried); on any failure the honest template takes over. */
export async function resolveAchadosScript(
  product: AchadosProduct,
  config: PipelineConfig,
  useLlm: boolean,
): Promise<{ script: AchadosScript; source: ScriptSource }> {
  if (useLlm) {
    try {
      return { script: await generateAchadosScript(product, config), source: "llm" };
    } catch (error) {
      logger.warn({ error: error instanceof Error ? error.message : String(error) }, "Achados LLM script failed; using the template");
    }
  }
  const script = buildTemplateScript(product);
  const issues = scriptIssues(script, product);
  if (issues.length > 0) throw new Error(`Roteiro do template não passou na checagem: ${issues.join("; ")}`);
  return { script, source: "template" };
}

/** Brand karaoke captions (its own hook/CTA cards off) plus the disclosure badge and scene headings. */
export function buildAchadosSubtitles(script: AchadosScript, brand: BrandTemplate, watermarkText?: string) {
  return (clip: ShortClip, width = 1080, height = 1920): string => {
    const captions = { ...brand, hook: false, cta: "", lowerThird: false };
    const ass = generateASSSubtitles(clip, width, height, watermarkText, resolveSubtitleStyle(), captions);
    const extra = [...disclosureEvents(clip.duration, width, brand), ...headingEvents(script.scenes, clip.transcript, width, brand)];
    return `${ass.trimEnd()}\n${extra.join("\n")}\n`;
  };
}

/** Product in, local short + publish copy (`.publish.json`) out. Never uploads anything. */
export async function runAchadosPipeline(
  product: AchadosProduct,
  config: PipelineConfig,
  options: AchadosOptions,
): Promise<AchadosResult> {
  const { script, source } = await resolveAchadosScript(product, config, options.useLlm);
  logger.info({ product: product.name, source, scenes: script.scenes.length }, "Achados script ready");
  const id = product.id ?? `achados-${nanoid(6)}`;
  const book = await buildAchadosBook(id, script, product.media, path.join(config.tempDir, "achados", id));
  const subtitles = buildAchadosSubtitles(script, loadBrandTemplate(["achados"]), options.watermarkText);
  const result = await runComicPipeline(book, {
    outputDir: config.outputDir,
    verticalWidth: config.verticalWidth,
    verticalHeight: config.verticalHeight,
    ttsVoice: options.ttsVoice,
    musicPath: options.musicPath,
    buildSubtitles: (clip) => subtitles(clip, config.verticalWidth, config.verticalHeight),
  });
  const copyPath = result.outputPath.replace(/\.mp4$/, ".publish.json");
  const copy = buildAchadosCopy(product, script);
  fs.writeFileSync(copyPath, JSON.stringify({ ...copy, affiliateUrl: product.affiliateUrl, videoPath: result.outputPath, scriptSource: source, script }, null, 2));
  return { ...result, copyPath, scriptSource: source };
}
