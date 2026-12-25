import { describe, expect, it } from "vitest";
import { DEFAULT_BRAND } from "../../src/core/brand-template.js";
import { progressBarEvents, progressBarHeight } from "../../src/core/subtitle-progress.js";

describe("progress bar", () => {
  it("is 0.6% of the height and never thinner than 6px", () => {
    expect(progressBarHeight(1920)).toBe(12);
    expect(progressBarHeight(400)).toBe(6);
  });

  it("draws a translucent track and a fill whose clip grows to full width over the clip", () => {
    const [track, fill] = progressBarEvents(30, 1080, 1920, { ...DEFAULT_BRAND, highlightColor: "#FF8800" });
    expect(track).toBe("Dialogue: 2,0:00:00.00,0:00:30.00,Bar,,0,0,0,,{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H000000&\\1a&H90&\\p1}m 0 0 l 1080 0 l 1080 12 l 0 12");
    expect(fill).toContain("Dialogue: 3,0:00:00.00,0:00:30.00,Bar,");
    expect(fill).toContain("\\1c&H0088FF&\\clip(0,0,0,12)\\t(0,30000,\\clip(0,0,1080,12))\\p1}");
  });

  it("draws nothing for an empty clip", () => {
    expect(progressBarEvents(0, 1080, 1920, DEFAULT_BRAND)).toEqual([]);
    expect(progressBarEvents(Number.NaN, 1080, 1920, DEFAULT_BRAND)).toEqual([]);
  });
});
