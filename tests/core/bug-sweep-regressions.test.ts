import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isPublicAddress } from "../../src/core/network-policy.js";
import { energyBonus } from "../../src/core/audio-signals.js";
import { resolveAnchors } from "../../src/core/clip-anchors.js";
import { snapToSentenceBoundaries } from "../../src/core/clip-boundary.js";
import { loadBrandTemplate, DEFAULT_BRAND } from "../../src/core/brand-template.js";
import { loadConfig } from "../../src/core/config.js";
import { formatASSTime } from "../../src/core/subtitle-format.js";
import { parseComicBook } from "../../src/core/comic/comic-book-schema.js";
import { dedupeCandidates } from "../../src/core/clip-overlap.js";

describe("bug sweep regressions", () => {
  it("blocks IPv4-mapped loopback and metadata addresses in hex form (WHATWG normalises them)", () => {
    expect(isPublicAddress("::ffff:7f00:1")).toBe(false);
    expect(isPublicAddress("::ffff:a9fe:a9fe")).toBe(false);
    expect(isPublicAddress("::127.0.0.1")).toBe(false);
    expect(isPublicAddress("::ffff:8.8.8.8")).toBe(true);
  });

  it("never emits a centisecond field of 100 (rounding carries into the seconds)", () => {
    expect(formatASSTime(1.999)).toBe("0:00:02.00");
    expect(formatASSTime(59.996)).toBe("0:01:00.00");
    expect(formatASSTime(3723.5)).toBe("1:02:03.50");
  });

  it("rejects comic ids that would escape the output directory", () => {
    const base = { title: "t", chapters: [{ id: "c1", title: "x", imagePath: "a.png", narrationText: "oi" }] };
    expect(() => parseComicBook({ ...base, id: "../../etc" })).toThrow();
    expect(() => parseComicBook({ ...base, id: "ok-book_1" })).not.toThrow();
  });

  it("sorts clips without a score last instead of producing NaN", () => {
    const clips = [
      { startTime: 0, endTime: 30 },
      { startTime: 100, endTime: 130, viralScore: 7 },
    ] as any[];
    expect(dedupeCandidates(clips).map((c) => c.startTime)).toEqual([100, 0]);
  });

  it("does not let a degenerate clip (end <= start) suppress every other clip", () => {
    const clips = [
      { startTime: 50, endTime: 10, viralScore: 9 },
      { startTime: 0, endTime: 30, viralScore: 8 },
      { startTime: 100, endTime: 130, viralScore: 7 },
    ] as any[];
    expect(dedupeCandidates(clips).map((c) => c.startTime)).toEqual([0, 100]);
  });

  it("gives a silent span no energy bonus", () => {
    const signals = { rmsPerSecond: [-90, -90, -90, -20, -20, -90] } as any;
    expect(energyBonus(0, 3, signals)).toBe(0);
  });

  it("does not anchor a quote to an empty (music-only) transcript row", () => {
    const clip = { title: "t", startTime: 10, endTime: 20, hookText: "oi tudo bem" } as any;
    const out = resolveAnchors(clip, [{ start: 9, end: 11, text: "" }] as any);
    expect(out.startTime).toBe(10);
    expect(out.hookSegment).toBeUndefined();
  });

  it("keeps a clip above the minimum when shrinking to max duration", () => {
    const segments = [
      { start: 0, end: 2, text: "a." },
      { start: 2.5, end: 4, text: "b." },
    ] as any[];
    const result = snapToSentenceBoundaries({ startTime: 0, endTime: 30 }, segments, { minShortDuration: 5, maxShortDuration: 15 } as any);
    expect(result.endTime - result.startTime).toBeGreaterThanOrEqual(5);
  });

  it("falls back to the default minimum viral score when the env value is empty or not numeric", () => {
    const previous = process.env.MIN_VIRAL_SCORE;
    try {
      process.env.MIN_VIRAL_SCORE = "";
      expect(loadConfig().minViralScore).toBe(7);
      process.env.MIN_VIRAL_SCORE = "abc";
      expect(loadConfig().minViralScore).toBe(7);
    } finally {
      if (previous === undefined) delete process.env.MIN_VIRAL_SCORE;
      else process.env.MIN_VIRAL_SCORE = previous;
    }
  });

  describe("brand template sanitising", () => {
    const previousDir = process.env.BRAND_TEMPLATES_DIR;
    afterEach(() => {
      if (previousDir === undefined) delete process.env.BRAND_TEMPLATES_DIR;
      else process.env.BRAND_TEMPLATES_DIR = previousDir;
    });

    it("drops values that would break the ASS header and keeps valid ones", () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
      process.env.BRAND_TEMPLATES_DIR = dir;
      fs.writeFileSync(path.join(dir, "default.json"), JSON.stringify({
        textColor: "#FF\nDialogue",
        font: "Evil,Font",
        fontScale: -4,
        hook: false,
      }));
      fs.writeFileSync(path.join(dir, "canal.json"), JSON.stringify({ highlightColor: "#00FF00" }));
      const brand = loadBrandTemplate(["canal"]);
      expect(brand.textColor).toBe(DEFAULT_BRAND.textColor);
      expect(brand.font).toBe(DEFAULT_BRAND.font);
      expect(brand.fontScale).toBe(DEFAULT_BRAND.fontScale);
      expect(brand.hook).toBe(false);
      expect(brand.highlightColor).toBe("#00FF00");
      fs.rmSync(dir, { recursive: true, force: true });
    });

    it("ignores a template that is not a JSON object", () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
      process.env.BRAND_TEMPLATES_DIR = dir;
      fs.writeFileSync(path.join(dir, "default.json"), "[1,2,3]");
      expect(loadBrandTemplate()).toEqual(DEFAULT_BRAND);
      fs.rmSync(dir, { recursive: true, force: true });
    });
  });
});
