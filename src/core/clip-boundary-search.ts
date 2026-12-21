import type { TranscriptSegment } from "../types.js";
import { sentenceStartIndex } from "./sentence-start.js";

export function isStrongPunctuation(text: string): boolean {
    const trimmed = text.trim();
    return trimmed.endsWith(".") || trimmed.endsWith("!") || trimmed.endsWith("?");
}

/**
 * Snaps to the start of the sentence containing the target time.
 */
export function findBestSegmentStart(targetTime: number, segments: TranscriptSegment[]): number {
    let index = segments.findIndex((seg) => seg.start <= targetTime && targetTime < seg.end);
    if (index < 0) index = segments.findIndex((seg) => seg.start >= targetTime);
    // Target lies past the last speech: snap to the final segment, not to 0:00.
    if (index < 0) return segments[segments.length - 1]!.start;
    // Open on the beginning of the sentence, not a mid-thought Whisper split.
    return segments[sentenceStartIndex(segments, index)]!.start;
}

/**
 * Snaps to the end of a segment, actively searching for strong punctuation
 * within a 5-second window of the target time.
 */
export function findBestSegmentEnd(targetTime: number, segments: TranscriptSegment[]): number {
    // Look for a segment near the target time that ends with punctuation
    const candidates = segments.filter(
        (s) => s.end >= targetTime - 5 && s.end <= targetTime + 5
    );

    // Prefer the latest candidate that has strong punctuation
    const strongMatch = [...candidates].reverse().find((s) => isStrongPunctuation(s.text));
    if (strongMatch) return strongMatch.end;

    // Fallback: just use the nearest segment end
    for (const seg of segments) {
        if (seg.end >= targetTime) return seg.end;
    }
    return segments[segments.length - 1].end;
}
