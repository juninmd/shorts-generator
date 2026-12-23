import { describe, expect, it } from "vitest";
import { buildWideAwareFraming, wideComposition } from "../../src/core/wide-layout.js";
import { buildSafeFramingFilter } from "../../src/core/short-framing.js";

describe("wideComposition", () => {
  it("fits the whole frame over a blurred, filled copy of itself", () => {
    const graph = wideComposition(1080, 1920);
    expect(graph).toContain("[wbg]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,boxblur");
    expect(graph).toContain("scale=1080:1920:flags=bicubic");
    expect(graph).toContain("[wfg]scale=1080:1920:force_original_aspect_ratio=decrease");
    expect(graph).toMatch(/\[wback\]\[wfront\]overlay=\(W-w\)\/2:\(H-h\)\/2\[wide\]$/);
  });
});

describe("buildWideAwareFraming", () => {
  it("is the plain crop chain without spans", () => {
    expect(buildWideAwareFraming("[0:v]", "crop=1:1", 1080, 1920)).toBe("[0:v]crop=1:1");
  });

  it("skips the crop branch when the whole clip is wide", () => {
    const graph = buildWideAwareFraming("[0:v]", "crop=1:1", 1080, 1920, [{ start: 0, end: Infinity }]);
    expect(graph.startsWith("[0:v]split=2[wfg][wbg];")).toBe(true);
    expect(graph).not.toContain("crop=1:1");
    expect(graph.endsWith("[wide]null")).toBe(true);
  });

  it("overlays the wide picture on the crop only inside the spans", () => {
    const graph = buildWideAwareFraming("[cv]", "crop=1:1", 1080, 1920, [{ start: 5, end: 9 }]);
    expect(graph).toContain("[cv]split=3[fsrc][wfg][wbg];[fsrc]crop=1:1[fcrop];");
    expect(graph.endsWith("[fcrop][wide]overlay=0:0:enable='between(t\\,5.000\\,9.000)'")).toBe(true);
  });
});

describe("buildSafeFramingFilter with wide spans", () => {
  it("keeps colour conversion and bar cropping before the split, and finishing after it", () => {
    const filter = buildSafeFramingFilter("sub.ass", 1080, 1920, null, 0.4, {
      cropBox: { x: 0, y: 60, width: 640, height: 360 }, colorFilter: "colorspace=all=bt709:iall=bt470bg:fast=1,",
      wide: [{ start: 1, end: 2 }],
    });
    expect(filter).toContain("[0:v]crop=640:360:0:60,colorspace=all=bt709:iall=bt470bg:fast=1,split=3");
    expect(filter).toContain("[fsrc]scale=");
    expect(filter).toContain("(in_w-1080)*0.4000");
    expect(filter).toContain("enable='between(t\\,1.000\\,2.000)',hqdn3d=");
    expect(filter.endsWith("ass='sub.ass'[base];[base]copy[v]")).toBe(true);
  });
});
