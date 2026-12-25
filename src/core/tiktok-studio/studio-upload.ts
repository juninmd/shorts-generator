import path from "node:path";
import type { CookieData } from "puppeteer-core";
import { runBatch } from "./studio-batch.js";
import { withStudioPage } from "./studio-browser.js";
import { loadCookies, studioFiles } from "./studio-files.js";
import { describePlan, describeSkipped, planUpload } from "./studio-plan.js";
import { publishVideo } from "./studio-publisher.js";

export interface StudioUploadOptions {
  dryRun?: boolean;
  /** Only for tests against a local page. */
  uploadUrl?: string;
}

/** Publishes the pending `.mp4` of a folder, one by one. Returns false when something needs attention. */
export async function uploadFolder(folder: string, { dryRun, uploadUrl }: StudioUploadOptions = {}): Promise<boolean> {
  const files = studioFiles();
  // History, folder and captions first: there may be no need to open the browser.
  const plan = await planUpload(folder, files);
  for (const line of describeSkipped(plan, files)) console.warn(line);
  const captionsOk = plan.invalid.length === 0;
  if (dryRun) {
    console.log(describePlan(plan));
    return captionsOk;
  }
  if (plan.ready.length === 0) {
    const skipped = plan.waiting.length + plan.invalid.length > 0;
    console.log(skipped ? "Nenhum outro vídeo para enviar." : "Todos os vídeos já foram enviados! Nada a fazer.");
    return captionsOk;
  }

  const cookies = await loadCookies<CookieData>(files);
  if (!cookies) {
    console.error(`Cookies não encontrados ou inválidos em ${files.cookies} (esperado: array JSON). Faça login no TikTok e exporte a sessão.`);
    return false;
  }

  const result = await withStudioPage(cookies, (page) => runBatch(plan, files, async (video, caption, aboutToPublish) => {
    const videoPath = path.resolve(folder, video);
    console.log(`Fazendo upload de: ${videoPath}`);
    await publishVideo(page, videoPath, { uploadUrl, caption, aboutToPublish });
  }));
  console.log(`Publicados: ${result.published.length}. Com problema: ${result.failed.length}.`);
  if (result.stopped) console.error(`Lote interrompido: ${result.stopped}`);
  if (result.failed.length > 0) console.error(`Detalhes em ${files.failed}.`);
  return captionsOk && !result.stopped && result.failed.length === 0;
}
