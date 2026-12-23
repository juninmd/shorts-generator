import path from "node:path";
import { z } from "zod";

const PHOTO = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const CLIP = new Set([".mp4", ".mov", ".webm", ".m4v"]);

export type MediaKind = "photo" | "clip";

/** Photo or clip by extension; anything else is rejected before any file is written. */
export function mediaKind(file: string): MediaKind | null {
  const ext = path.extname(file).toLowerCase();
  return PHOTO.has(ext) ? "photo" : CLIP.has(ext) ? "clip" : null;
}

const fact = z.string().trim().min(3).max(160);

export const AchadosProductSchema = z.object({
  /** Becomes a directory name: letters, digits, _ and - only. */
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/).optional(),
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40),
  /** Only what the owner saw: the script never makes a price up, and without this it says none. */
  price: z.object({
    text: z.string().trim().min(1).max(40),
    seenAt: z.string().trim().min(1).max(60).optional(),
    seenOn: z.string().trim().min(1).max(40).optional(),
  }).optional(),
  affiliateUrl: z.string().url().refine((u) => /^https?:\/\//i.test(u), "affiliateUrl deve ser http(s)"),
  media: z.array(z.string().min(1).refine((m) => mediaKind(m) !== null, "mídia deve ser foto (png/jpg/webp) ou vídeo (mp4/mov/webm)"))
    .min(1).max(8),
  /** Real facts from the owner; benefits are taken ONLY from this list. */
  features: z.array(fact).min(2).max(6),
  audience: z.string().trim().min(3).max(120).optional(),
  /** Optional opening line written by the owner (a problem or a surprising use). */
  hook: z.string().trim().min(3).max(90).optional(),
});

export type AchadosProduct = z.infer<typeof AchadosProductSchema>;

/** Validates a `--product` JSON; media paths are resolved against the JSON file's folder. */
export function parseAchadosProduct(raw: unknown, baseDir: string): AchadosProduct {
  const product = AchadosProductSchema.parse(raw);
  return { ...product, media: product.media.map((m) => path.resolve(baseDir, m)) };
}

/** Every piece of text the owner supplied: the source of truth for numbers and claims. */
export function productFacts(product: AchadosProduct): string {
  const price = product.price ? [product.price.text, product.price.seenAt, product.price.seenOn] : [];
  return [product.name, product.category, product.audience, product.hook, ...price, ...product.features]
    .filter(Boolean).join("\n");
}
