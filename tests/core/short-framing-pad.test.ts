import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSafeFramingFilter } from "../../src/core/short-framing.js";
import { ffmpegBin } from "../../src/core/ffmpeg-bin.js";

// Regression: a crop narrower than 9:16 (e.g. a letterbox box on a vertical source)
// made `scale=h=-1` produce an odd-width frame, and the following pad failed with
// "Padded dimensions cannot be smaller than input dimensions".
describe("buildSafeFramingFilter on a sub-9:16 crop", () => {
  it("renders a 650x1308 crop to a 1080x1920 frame without a pad error", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "framing-"));
    try {
      const ass = path.join(dir, "empty.ass");
      fs.writeFileSync(ass, "[Script Info]\nScriptType: v4.00+\n");
      const graph = buildSafeFramingFilter(ass, 1080, 1920, null, 0.5, {
        videoInput: "[0:v]",
        cropBox: { width: 650, height: 1308, x: 82, y: 200 },
      });
      const out = execFileSync(ffmpegBin(), [
        "-v", "error", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30:duration=1,format=yuv420p",
        "-filter_complex", graph, "-map", "[v]", "-frames:v", "1", path.join(dir, "frame.png"),
      ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      expect(out).not.toContain("Padded dimensions");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
