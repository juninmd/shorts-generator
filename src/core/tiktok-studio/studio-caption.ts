import fs from "node:fs";
import path from "node:path";
import type { Page } from "puppeteer-core";

const EDITOR = 'div[contenteditable="true"]';

/** Caption text from the `.json` next to the video. Throws with what to fix. */
export function captionFromJson(raw: string): string {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    throw new Error(`JSON inválido (${(error as Error).message})`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error('esperado um objeto com "caption" e/ou "hashtags"');
  const { caption = "", hashtags = [], ...rest } = data as Record<string, unknown>;
  // Ignoring an unknown field would publish now a video someone believed was scheduled.
  if (Object.keys(rest).length > 0) throw new Error(`campo não suportado: ${Object.keys(rest).join(", ")}`);
  if (typeof caption !== "string") throw new Error('"caption" precisa ser texto');
  if (!Array.isArray(hashtags) || !hashtags.every((tag) => typeof tag === "string" && /^#?[^\s#]+$/.test(tag))) {
    throw new Error('"hashtags" precisa ser uma lista de palavras sem espaço');
  }
  const tags = hashtags.map((tag: string) => `#${tag.replace(/^#/, "")}`).join(" ");
  const text = [caption.trim(), tags].filter(Boolean).join(" ");
  if (!text) throw new Error("legenda vazia");
  return text;
}

/** Caption of `video.json` beside `video.mp4`; `undefined` without it (TikTok then uses the file name). */
export async function loadCaption(folder: string, video: string, files: string[]): Promise<string | undefined> {
  const name = `${path.parse(video).name}.json`;
  if (!files.includes(name)) return undefined;
  const raw = await fs.promises.readFile(path.join(folder, name), "utf8");
  try {
    // Windows editors may write a BOM, which JSON.parse refuses.
    return captionFromJson(raw.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`);
  }
}

const compact = (text: string) => text.replace(/[\s\u200B\uFEFF]+/g, " ").trim();

/** Replaces the caption TikTok suggests and reads it back, so a wrong text is never published. */
export async function fillCaption(page: Page, caption: string, timeout: number): Promise<void> {
  await page.waitForSelector(EDITOR, { visible: true, timeout });
  await page.click(EDITOR);
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.down(modifier);
  await page.keyboard.press("A");
  await page.keyboard.up(modifier);
  await page.keyboard.press("Backspace");
  // The trailing space closes the suggestion list the last hashtag opens over the button.
  await page.keyboard.type(`${caption.replace(/\r\n?/g, "\n")} `);
  const written = await page.$eval(EDITOR, (editor) => (editor as unknown as { innerText: string }).innerText);
  if (compact(written) !== compact(caption)) {
    throw new Error(`a legenda não entrou como esperado; o editor mostra "${compact(written).slice(0, 80)}"`);
  }
}
