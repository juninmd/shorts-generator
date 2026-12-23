// Renders a clip through the real short renderer (speaker tracking, framing, delivery).
// Usage (from the repo root): bun docs/evidence/speaker-framing/render.ts <in.mp4> <out.mp4> <seconds>
import fs from "node:fs";
import path from "node:path";
import { renderShort } from "../../../src/core/short-renderer.js";
import type { PipelineConfig, ShortClip } from "../../../src/types.js";

const [input, output, seconds] = process.argv.slice(2);
const ass = path.join(path.dirname(output!), "empty.ass");
fs.writeFileSync(ass, "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n");
const clip = { startTime: 0, duration: Number(seconds), words: [], transcript: [] } as unknown as ShortClip;
const config = { verticalWidth: 1080, verticalHeight: 1920, videoEncoder: "libx264" } as unknown as PipelineConfig;
await renderShort(input!, output!, ass, clip, config);
console.log(`rendered ${output}`);
