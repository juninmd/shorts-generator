import fs from "node:fs";
import path from "node:path";
import { downloadImage } from "../generated/safe-media.js";
import type { Scene } from "../generated/scene-short.js";
import type { SceneScript } from "../generated/scene-script.js";
import type { SceneVisual } from "../generated/scene-video.js";
import { logger } from "../logger.js";
import { runBinary } from "../run-binary.js";
import { money } from "./radar-prompts.js";
import type { DealPick } from "./radar-select.js";

export interface PickMedia {
  readonly photo: SceneVisual;
  readonly chart: SceneVisual;
}

/** The product's price history, drawn from the radar's own readings: the part no other video has. */
async function drawChart(pick: DealPick, file: string): Promise<string> {
  const spec = {
    out: file,
    title: "Histórico de preço no radar",
    prices: [...pick.deal.seriesDates.map((p) => p.price), pick.story.now],
    usual: pick.story.usual,
    usualLabel: `mais comum ${money(pick.story.usual)}`,
    nowLabel: `agora ${money(pick.story.now)}`,
  };
  const specPath = `${file}.json`;
  fs.writeFileSync(specPath, JSON.stringify(spec), "utf-8");
  await runBinary(process.env.PYTHON_BIN || "python", [path.resolve("scripts", "price_chart.py"), specPath], { timeout: 60_000 });
  return file;
}

export async function preparePickMedia(picks: readonly DealPick[], dir: string): Promise<{ media: PickMedia[]; warnings: string[] }> {
  fs.mkdirSync(dir, { recursive: true });
  const warnings: string[] = [];
  const media: PickMedia[] = [];
  for (const [index, pick] of picks.entries()) {
    const chart: SceneVisual = { file: await drawChart(pick, path.join(dir, `chart-${index + 1}.png`)), whole: true };
    let photo: SceneVisual = chart;
    try {
      photo = { file: await downloadImage(pick.deal.image!, dir, `photo-${index + 1}`) };
    } catch (error) {
      logger.warn({ product: pick.name, error: error instanceof Error ? error.message : String(error) }, "Product photo unavailable");
      warnings.push(`Sem a foto de "${pick.name}"`);
    }
    media.push({ photo, chart });
  }
  return { media, warnings };
}

/** Reading a price aloud takes seconds; a last cut keeps the chart from sitting still meanwhile. */
const closeUp = (photo: SceneVisual): SceneVisual => (photo.whole ? photo : { ...photo, crop: { x: 0.5, zoom: 1.45 } });

/** The scene that says the price shows the chart; a product's own scene goes photo, chart, photo. */
export function radarScenes(script: SceneScript, picks: readonly DealPick[], media: readonly PickMedia[]): Scene[] {
  let body = 0;
  return script.scenes.map((scene) => {
    const several = picks.length > 1;
    if (scene.role !== "body") {
      return { ...scene, visuals: scene.role === "hook" && several ? media.map((m) => m.photo) : [media[0]!.photo] };
    }
    const index = several ? body++ : 0;
    const pick = picks[index]!;
    const saysPrice = scene.narration.includes(money(pick.story.now));
    const { photo, chart } = media[index]!;
    return {
      ...scene,
      heading: saysPrice ? money(pick.story.now) : scene.heading,
      visuals: several ? [photo, chart, closeUp(photo)] : [saysPrice ? chart : photo],
    };
  });
}
