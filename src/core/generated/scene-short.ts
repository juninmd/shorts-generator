import type { ShortClip } from "../../types.js";
import { disclosureEvents, headingEvents } from "../achados/achados-overlays.js";
import { narrateAnimatedChapters, resolveNarrationConfig, type VoiceProvider } from "../animated/narration.js";
import { loadBrandTemplate, type BrandTemplate } from "../brand-template.js";
import { runComicPipeline } from "../comic/comic-pipeline.js";
import type { ComicChapter, ComicShortResult } from "../comic/comic-types.js";
import { generateASSSubtitles } from "../subtitle.js";
import { resolveSubtitleStyle } from "../subtitle-format.js";
import { withShade } from "./scene-shade.js";
import { renderSceneClip, type FrameSize, type SceneVisual } from "./scene-video.js";

export type SceneRole = "hook" | "body" | "cta";

export interface Scene {
  readonly role: SceneRole;
  /** Up to 4 words on screen. */
  readonly heading: string;
  readonly narration: string;
  readonly visuals: readonly SceneVisual[];
}

export interface SceneShort {
  readonly id: string;
  readonly title: string;
  /** Small line kept at the top for the whole video (series and part, date of a price, paid notice). */
  readonly badge: string;
  readonly brand: string;
  readonly scenes: readonly Scene[];
  /** Voice tried first when ANIMATED_VOICE does not choose one; the paid voice stays as the reserve. */
  readonly firstVoice?: VoiceProvider;
}

export interface SceneShortOptions extends FrameSize {
  readonly outputDir: string;
  readonly musicPath?: string;
  readonly watermarkText?: string;
}

/** Karaoke captions plus the badge and one heading per scene. */
export function sceneSubtitles(short: SceneShort, clip: ShortClip, size: FrameSize, brand: BrandTemplate, watermarkText?: string): string {
  const captions: BrandTemplate = { ...brand, hook: false, cta: "", lowerThird: false, captionPosition: "bottom" };
  const ass = generateASSSubtitles(clip, size.width, size.height, watermarkText, resolveSubtitleStyle(), captions);
  // Headings are laid out for 9:16; on a wide compilation the captions alone carry the text.
  if (size.width > size.height) return withShade(ass, clip.duration, size);
  const headings = short.scenes.map(({ role, heading }) => ({ role: role === "body" ? "benefit" as const : role, heading }));
  const extra = [
    ...disclosureEvents(clip.duration, size.width, brand, short.badge),
    ...headingEvents(headings, clip.transcript, size.width, brand),
  ];
  return `${withShade(ass, clip.duration, size).trimEnd()}\n${extra.join("\n")}\n`;
}

/** Narrated scenes over pictures and clips, with a reserve voice when the first one fails. */
export async function renderSceneShort(short: SceneShort, options: SceneShortOptions): Promise<ComicShortResult> {
  const size = { width: options.width, height: options.height };
  const brand = loadBrandTemplate([short.brand]);
  const voice = resolveNarrationConfig({ ANIMATED_VOICE: short.firstVoice, ...process.env });
  const chapters: ComicChapter[] = short.scenes.map((scene, i) => ({
    id: `s${i + 1}`, title: scene.heading, imagePath: "", narrationText: scene.narration,
  }));
  const visualsOf = new Map(chapters.map((chapter, i) => [chapter.id, short.scenes[i]!.visuals]));
  return runComicPipeline({ id: short.id, title: short.title, chapters }, {
    outputDir: options.outputDir,
    verticalWidth: options.width,
    verticalHeight: options.height,
    ttsVoice: voice.edgeVoice,
    musicPath: options.musicPath,
    narrate: (list, dir) => narrateAnimatedChapters(list, dir, voice),
    renderChapter: (narrated, clipPath) => renderSceneClip(narrated, visualsOf.get(narrated.id)!, clipPath, size),
    buildSubtitles: (clip) => sceneSubtitles(short, clip, size, brand, options.watermarkText),
  });
}
