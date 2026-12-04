import { z } from "zod";
import type { ComicBook } from "./comic-types.js";

// Ids become directory and file names, so they are restricted to a safe alphabet (no "../").
const safeId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/, "id deve conter só letras, números, _ e -");

const ComicBookSchema = z.object({
  id: safeId,
  title: z.string().min(1),
  chapters: z.array(z.object({
    id: safeId,
    title: z.string(),
    imagePath: z.string().min(1),
    videoPath: z.string().min(1).optional(),
    overlayPath: z.string().min(1).optional(),
    narrationText: z.string().min(1),
  })).min(1),
});

/** Validates a user-supplied `--book` JSON before any file is written. */
export function parseComicBook(raw: unknown): ComicBook {
  return ComicBookSchema.parse(raw) as ComicBook;
}
