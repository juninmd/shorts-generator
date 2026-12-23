import { describe, expect, it, afterEach } from "vitest";
import {
  WHOLE_CLIP, coversWholeClip, followedKeyframes, remapSpans, wideEnableExpression, wideFallbackEnabled, wideSpans,
} from "../../src/core/wide-spans.js";

const s = (t: number, x: number | null) => ({ t, x });

describe("wideSpans", () => {
  it("is empty when every sample has a speaker", () => {
    expect(wideSpans([s(0.25, 0.5), s(0.75, 0.6)])).toEqual([]);
  });

  it("snaps the edges to the camera cuts and merges neighbouring samples", () => {
    const samples = [s(0.25, 0.5), s(0.75, null), s(1.25, null), s(1.75, 0.5)];
    expect(wideSpans(samples, [0.6, 1.4])).toEqual([{ start: 0.6, end: 1.4 }]);
  });

  it("uses the midpoint without a cut, and the clip edges at either end", () => {
    expect(wideSpans([s(0.25, null), s(0.75, 0.5), s(1.25, null)])).toEqual([
      { start: 0, end: 0.5 }, { start: 1, end: Infinity },
    ]);
  });
});

describe("followedKeyframes", () => {
  it("gives samples without a speaker the next followed position, else the previous one", () => {
    expect(followedKeyframes([s(0.25, 0.2), s(0.75, null), s(1.25, 0.8), s(1.75, null)])).toEqual([
      s(0.25, 0.2), s(0.75, 0.8), s(1.25, 0.8), s(1.75, 0.8),
    ]);
  });

  it("is empty when nobody was followed", () => {
    expect(followedKeyframes([s(0.25, null)])).toEqual([]);
  });
});

describe("remapSpans", () => {
  const ranges = [{ start: 0, end: 2 }, { start: 3, end: 8 }];

  it("returns the spans unchanged without a cut plan", () => {
    expect(remapSpans(WHOLE_CLIP)).toBe(WHOLE_CLIP);
  });

  it("moves spans onto the edited timeline, keeps an open end and drops spans cut away", () => {
    expect(remapSpans([{ start: 2.2, end: 2.8 }, { start: 4, end: 5 }, { start: 7, end: Infinity }], ranges))
      .toEqual([{ start: 3, end: 4 }, { start: 6, end: Infinity }]);
  });
});

describe("wide helpers", () => {
  afterEach(() => { delete process.env.WIDE_FALLBACK; });

  it("is on unless WIDE_FALLBACK=false", () => {
    expect(wideFallbackEnabled()).toBe(true);
    process.env.WIDE_FALLBACK = "false";
    expect(wideFallbackEnabled()).toBe(false);
  });

  it("knows a whole-clip span", () => {
    expect(coversWholeClip(WHOLE_CLIP)).toBe(true);
    expect(coversWholeClip([{ start: 1, end: Infinity }])).toBe(false);
    expect(coversWholeClip([{ start: 0, end: 4 }])).toBe(false);
    expect(coversWholeClip([])).toBe(false);
  });

  it("builds an ffmpeg timeline expression", () => {
    expect(wideEnableExpression([{ start: 1, end: 2.5 }, { start: 6, end: Infinity }]))
      .toBe("between(t\\,1.000\\,2.500)+gte(t\\,6.000)");
  });
});
