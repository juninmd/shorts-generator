import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runBinary } from "../../../src/core/run-binary.js";
import { buildDemoProduct, DEMO_PRODUCT, demoMediaJobs } from "../../../src/core/achados/achados-demo.js";
import { AchadosProductSchema } from "../../../src/core/achados/achados-product.js";

vi.mock("../../../src/core/run-binary.js", () => ({ runBinary: vi.fn() }));
vi.mock("../../../src/core/ffmpeg-bin.js", () => ({ ffmpegBin: () => "ffmpeg" }));
vi.mock("../../../src/core/ffmpeg-env.js", () => ({ buildFontEnv: () => ({}) }));
vi.mock("../../../src/core/quiz/quiz-fonts.js", () => ({ resolveQuizFont: () => "font.ttf" }));

describe("achados demo product", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(runBinary).mockImplementation(async (_bin, args) => {
      fs.writeFileSync(args.at(-1)!, "x");
      return { stdout: "", stderr: "" };
    });
  });

  it("is fictional, has a fake link and passes the product schema", () => {
    expect(DEMO_PRODUCT.affiliateUrl).toBe("https://exemplo.com/produto-demo");
    expect(DEMO_PRODUCT.name).toContain("demo");
    expect(AchadosProductSchema.safeParse({ ...DEMO_PRODUCT, media: ["a.png"] }).success).toBe(true);
  });

  it("draws a square photo, a landscape photo and an animated portrait clip", () => {
    const jobs = demoMediaJobs("/d", "font.ttf");
    expect(jobs.map((j) => path.basename(j.file))).toEqual(["demo-foto-1.png", "demo-foto-2.png", "demo-video.mp4"]);
    expect(jobs[0]!.args.join(" ")).toContain("s=1080x1080");
    expect(jobs[1]!.args.join(" ")).toContain("s=1600x900");
    expect(jobs[2]!.args.join(" ")).toContain("abs(sin(PI*t/2))");
    for (const job of jobs) expect(job.args.join(" ")).toContain("PRODUTO FICTICIO");
  });

  it("renders the media once and reuses it on the next run", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "achados-demo-"));
    const first = await buildDemoProduct(dir);
    expect(first.media).toHaveLength(3);
    expect(runBinary).toHaveBeenCalledTimes(3);
    await buildDemoProduct(dir);
    expect(runBinary).toHaveBeenCalledTimes(3);
  });
});
