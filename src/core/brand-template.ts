import fs from "node:fs";
import path from "node:path";

/** Heavy geometric sans bundled in assets/fonts (OFL): reads well over video at small sizes. */
export const DEFAULT_FONT = "Poppins ExtraBold";

/** Per-channel caption/overlay look. Colors are "#RRGGBB". */
export interface BrandTemplate {
  font: string;
  textColor: string;
  highlightColor: string;
  keywordColor: string;
  outlineColor: string;
  fontScale: number;
  /** `bottom` sits just above the Shorts buttons, for layouts with a picture in the middle. */
  captionPosition: "lower" | "center" | "bottom";
  /** Title card in the first seconds. */
  hook: boolean;
  hookSeconds: number;
  /** Closing call to action; empty disables it. */
  cta: string;
  ctaSeconds: number;
  /** Presenter name tag when the speaker is known. */
  lowerThird: boolean;
  emoji: boolean;
  pop: boolean;
  /** Thin bar along the top edge that fills as the short plays. */
  progressBar: boolean;
  /** Brings the opening hook card back over the last moments so the replay starts seamlessly. */
  loopHook: boolean;
}

export const DEFAULT_BRAND: BrandTemplate = {
  font: DEFAULT_FONT,
  textColor: "#FFFFFF",
  highlightColor: "#FFFF00",
  keywordColor: "#FF8A00",
  outlineColor: "#000000",
  fontScale: 1,
  captionPosition: "lower",
  hook: true,
  hookSeconds: 2.8,
  cta: "",
  ctaSeconds: 2.5,
  lowerThird: true,
  emoji: false,
  pop: true,
  progressBar: true,
  loopHook: true,
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
// Values are interpolated into the ASS header: a newline or comma here would inject a line or break a Style row.
const SAFE_FONT = /^[^,\r\n]{1,80}$/;

/** Drops fields whose value could break the ASS header; the default for each dropped field applies. */
function sanitizeTemplate(raw: Record<string, unknown>): Partial<BrandTemplate> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const ok = key.endsWith("Color") ? typeof value === "string" && HEX_COLOR.test(value)
      : key === "font" ? typeof value === "string" && SAFE_FONT.test(value)
      : key === "fontScale" ? typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 3
      : true;
    if (ok) out[key] = value;
  }
  return out as Partial<BrandTemplate>;
}

function readTemplateFile(file: string): Partial<BrandTemplate> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf-8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? sanitizeTemplate(parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

const slug = (value: string): string =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Template resolution: built-in defaults < `<BRAND_TEMPLATES_DIR>/default.json`
 * < the first matching `<dir>/<channel id or name slug>.json` < env switches
 * (CAPTION_FONT, CAPTION_EMOJI, HOOK_OVERLAY, LOWER_THIRD, CTA_TEXT, PROGRESS_BAR, LOOP_HOOK).
 */
export function loadBrandTemplate(channelKeys: Array<string | undefined> = []): BrandTemplate {
  const dir = process.env.BRAND_TEMPLATES_DIR || "brand-templates";
  const keys = channelKeys.filter((key): key is string => Boolean(key)).map(slug).filter(Boolean);
  const channelFile = keys.map((key) => path.join(dir, `${key}.json`)).find((file) => fs.existsSync(file));
  const brand: BrandTemplate = {
    ...DEFAULT_BRAND,
    ...readTemplateFile(path.join(dir, "default.json")),
    ...(channelFile ? readTemplateFile(channelFile) : {}),
  };
  if (process.env.CAPTION_FONT && SAFE_FONT.test(process.env.CAPTION_FONT)) brand.font = process.env.CAPTION_FONT;
  if (process.env.CAPTION_EMOJI) brand.emoji = process.env.CAPTION_EMOJI === "true";
  if (process.env.HOOK_OVERLAY) brand.hook = process.env.HOOK_OVERLAY !== "false";
  if (process.env.LOWER_THIRD) brand.lowerThird = process.env.LOWER_THIRD !== "false";
  if (process.env.CTA_TEXT) brand.cta = process.env.CTA_TEXT;
  if (process.env.PROGRESS_BAR) brand.progressBar = process.env.PROGRESS_BAR !== "false";
  if (process.env.LOOP_HOOK) brand.loopHook = process.env.LOOP_HOOK !== "false";
  return brand;
}
