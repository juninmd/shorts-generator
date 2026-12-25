import fs from "node:fs";
import path from "node:path";
import { loadCaption } from "./studio-caption.js";
import { loadFailures, loadUploaded, type Failures, type StudioFiles } from "./studio-files.js";

export interface UploadPlan {
  /** In upload order. */
  ready: { video: string; caption?: string }[];
  /** May already be live: resending without a check would publish a duplicate. */
  waiting: string[];
  /** The caption file has a problem: publishing without it would be worse than waiting. */
  invalid: { video: string; reason: string }[];
  uploaded: Set<string>;
  failures: Failures;
}

/** `.mp4` in any case (CLIP.MP4 is not skipped), not sent yet, in a stable order. */
export function selectPendingVideos(files: string[], uploaded: Set<string>): string[] {
  return files.filter((file) => path.extname(file).toLowerCase() === ".mp4" && !uploaded.has(file)).sort();
}

/** Decides what would be sent. Only reads files: opens no browser and writes nothing. */
export async function planUpload(folder: string, files: StudioFiles): Promise<UploadPlan> {
  const [uploaded, failures, names] = await Promise.all([
    loadUploaded(files),
    loadFailures(files),
    fs.promises.readdir(folder),
  ]);
  const plan: UploadPlan = { ready: [], waiting: [], invalid: [], uploaded, failures };
  for (const video of selectPendingVideos(names, uploaded)) {
    if (failures[video]?.status === "unconfirmed") {
      plan.waiting.push(video);
      continue;
    }
    try {
      plan.ready.push({ video, caption: await loadCaption(folder, video, names) });
    } catch (error) {
      plan.invalid.push({ video, reason: (error as Error).message });
    }
  }
  return plan;
}

/** What stays out of this run, one line each. */
export function describeSkipped(plan: UploadPlan, files: StudioFiles): string[] {
  const lines = plan.invalid.map(({ video, reason }) => `Legenda com problema, ${video} não será enviado: ${reason}`);
  if (plan.waiting.length === 0) return lines;
  return [
    `Aguardando conferência no TikTok Studio (não serão reenviados): ${plan.waiting.join(", ")}`,
    `Se não foram publicados, apague a entrada em ${files.failed} para tentar de novo.`,
    ...lines,
  ];
}

/** What `--dry-run` shows. */
export function describePlan(plan: UploadPlan): string {
  const lines = plan.ready.map(({ video, caption }, i) =>
    `${i + 1}. ${video}\n   legenda: ${caption?.replace(/\n/g, "\n            ") ?? "(sem arquivo: o TikTok usa o nome do vídeo)"}`);
  return [...lines, `Seriam enviados: ${plan.ready.length}. Já enviados antes: ${plan.uploaded.size}. Nada foi publicado.`].join("\n");
}
