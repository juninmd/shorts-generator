import type { TranscriptWord } from "../../types.js";

/** One chapter/page of a comic short: an image plus the narration spoken over it. */
export interface ComicChapter {
  id: string;
  title: string;
  imagePath: string;
  /** Optional stock/B-roll footage shown instead of the still image (faceless mode). */
  videoPath?: string;
  /** Transparent PNG drawn over `videoPath` (e.g. on-screen verse text). */
  overlayPath?: string;
  narrationText: string;
}

export interface ComicBook {
  id: string;
  title: string;
  chapters: ComicChapter[];
}

/** Narration audio synthesized for a chapter, with word-level timing for subtitles. */
export interface NarratedChapter extends ComicChapter {
  audioPath: string;
  durationSec: number;
  words: TranscriptWord[];
}

export interface ComicShortResult {
  id: string;
  bookTitle: string;
  outputPath: string;
  subtitlePath: string;
  durationSec: number;
  chapters: number;
  /** True when no voice was available for some chapter, so the video needs a human look. */
  silent?: boolean;
}
