import fs from "node:fs";
import path from "node:path";
import { ffmpegBin } from "../ffmpeg-bin.js";
import { buildFontEnv } from "../ffmpeg-env.js";
import { runBinary } from "../run-binary.js";
import { resolveQuizFont } from "../quiz/quiz-fonts.js";
import type { AchadosProduct } from "./achados-product.js";

/** FICTIONAL product for `--demo`: no real brand, price as "seen" at an example shop, fake link. */
export const DEMO_PRODUCT: Omit<AchadosProduct, "media"> = {
  id: "achados-demo",
  name: "Clipe magnético de cabos (produto demo)",
  category: "Organização",
  price: { text: "R$ 29,90", seenAt: "uma loja de exemplo", seenOn: "22/12/2026" },
  affiliateUrl: "https://exemplo.com/produto-demo",
  features: [
    "segura até 3 cabos de uma vez",
    "o ímã solta o cabo com um puxão e prende de volta sozinho",
    "cola na mesa e sai sem deixar marca",
  ],
  audience: "quem vive caçando o carregador atrás da mesa",
  hook: "Seu carregador some atrás da mesa todo dia?",
};

const CABLES = ["0xE63946", "0x2A9D8F", "0xF4A261"] as const;
const box = (x: number | string, y: number | string, w: number, h: number, c: string) =>
  `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${c}:t=fill`;
const label = (font: string, text: string, size: number, y: number) =>
  `drawtext=fontfile=${font}:text='${text}':fontsize=${size}:fontcolor=white@0.85:x=(w-text_w)/2:y=${y}`;

/** The clip body with three cables; `cableY(i)` lets the video version animate them. */
function clipDrawing(cx: number, baseY: number, font: string, cableY: (i: number) => string | number): string[] {
  return [
    ...CABLES.map((c, i) => box(cx - 145 + i * 128, cableY(i), 34, 480, c)),
    box(cx - 210, baseY, 420, 150, "0x1E1E1E"),
    ...CABLES.map((_, i) => box(cx - 160 + i * 128, baseY - 15, 64, 30, "0x555555")),
    `drawtext=fontfile=${font}:text='DEMO':fontsize=56:fontcolor=white:x=${cx}-text_w/2:y=${baseY + 50}`,
  ];
}

/** Square photo, landscape photo and a portrait clip, drawn with ffmpeg (nothing downloaded). */
export function demoMediaJobs(dir: string, font: string): { file: string; args: string[] }[] {
  const tag = label(font, "IMAGEM ILUSTRATIVA - PRODUTO FICTICIO", 32, 0);
  const square = path.join(dir, "demo-foto-1.png");
  const wide = path.join(dir, "demo-foto-2.png");
  const clip = path.join(dir, "demo-video.mp4");
  const gradient = (size: string, a: string, b: string, extra = "") =>
    `gradients=s=${size}:c0=${a}:c1=${b}:nb_colors=2:x0=0:y0=0:x1=1080:y1=1080${extra}`;
  return [
    {
      file: square,
      args: ["-y", "-f", "lavfi", "-i", gradient("1080x1080", "0xF3EEE6", "0xCFC2B0", ":d=1"), "-vf",
        [box(0, 760, 1080, 320, "0x8B6B4A"), ...clipDrawing(540, 630, font, (i) => 150 - (i % 2) * 40), tag.replace("y=0", "y=1000")].join(","),
        "-frames:v", "1", square],
    },
    {
      file: wide,
      args: ["-y", "-f", "lavfi", "-i", gradient("1600x900", "0x2B2D42", "0x1B1C2B", ":d=1"), "-vf",
        [box(80, 120, 760, 470, "0x8D99AE"), box(110, 150, 700, 410, "0x111827"), box(0, 680, 1600, 220, "0x4A3B2F"),
          ...clipDrawing(1180, 560, font, () => 80), tag.replace("y=0", "y=820")].join(","),
        "-frames:v", "1", wide],
    },
    {
      file: clip,
      args: ["-y", "-f", "lavfi", "-i", gradient("1080x1920", "0xF3EEE6", "0xCFC2B0", ":d=4:speed=0.02"), "-vf",
        [box(0, 1010, 1080, 910, "0x8B6B4A"),
          ...clipDrawing(540, 880, font, (i) => (i === 1 ? "270+260*abs(sin(PI*t/2))" : 400)),
          tag.replace("y=0", "y=1560")].join(","),
        "-t", "4", "-r", "30", "-pix_fmt", "yuv420p", "-c:v", "libx264", clip],
    },
  ];
}

/** Writes the demo media (once) and returns the demo product pointing at it. */
export async function buildDemoProduct(dir: string): Promise<AchadosProduct> {
  fs.mkdirSync(dir, { recursive: true });
  const font = resolveQuizFont();
  const jobs = demoMediaJobs(dir, font);
  for (const job of jobs) {
    if (!fs.existsSync(job.file)) await runBinary(ffmpegBin(), job.args, { maxBuffer: 8 * 1024 * 1024, env: buildFontEnv() });
  }
  return { ...DEMO_PRODUCT, media: jobs.map((job) => job.file) };
}
