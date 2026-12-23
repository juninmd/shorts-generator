import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runBinary } from "../../../src/core/run-binary.js";
import { assignMedia, buildAchadosBook, framePhotoArgs, PHOTO_BOX } from "../../../src/core/achados/achados-media.js";
import { script } from "./achados-fixture.js";

vi.mock("../../../src/core/run-binary.js", () => ({ runBinary: vi.fn() }));
vi.mock("../../../src/core/ffmpeg-bin.js", () => ({ ffmpegBin: () => "ffmpeg" }));
vi.mock("../../../src/core/ffmpeg-env.js", () => ({ buildFontEnv: () => ({}) }));

const touch = (dir: string, name: string): string => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, "x");
  return file;
};

describe("achados media", () => {
  let dir: string;
  beforeEach(() => {
    vi.clearAllMocks();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "achados-media-"));
    vi.mocked(runBinary).mockImplementation(async (_bin, args) => {
      fs.writeFileSync(args.at(-1)!, "png");
      return { stdout: "", stderr: "" };
    });
  });

  it("frames a photo on a blurred cover of itself without cropping the product", () => {
    const args = framePhotoArgs("in.jpg", "out.png");
    expect(args.slice(0, 3)).toEqual(["-y", "-i", "in.jpg"]);
    expect(args.join(" ")).toContain(`scale=${PHOTO_BOX.width}:${PHOTO_BOX.height}:force_original_aspect_ratio=decrease`);
    expect(args.join(" ")).toContain("gblur");
    expect(args.at(-1)).toBe("out.png");
  });

  it("cycles media and gives the proof scene a clip when there is one", () => {
    expect(assignMedia(script(), ["a.png", "b.png"])).toEqual(["a.png", "b.png", "a.png", "b.png", "a.png", "b.png"]);
    expect(assignMedia(script(), ["a.png", "c.mp4"])).toEqual(["a.png", "c.mp4", "a.png", "c.mp4", "c.mp4", "a.png"]);
    expect(assignMedia(script(), ["a.png", "b.png", "c.mp4"])).toEqual(["a.png", "b.png", "c.mp4", "a.png", "c.mp4", "a.png"]);
    expect(assignMedia(script(), ["solo.png"])).toEqual(Array(6).fill("solo.png"));
  });

  it("builds one chapter per scene: framed stills once per photo, footage for clips", async () => {
    const photo = touch(dir, "a.png");
    const clip = touch(dir, "c.mp4");
    const book = await buildAchadosBook("demo", script(), [photo, clip], path.join(dir, "work"));
    expect(book).toMatchObject({ id: "demo", title: "Seu café esfria antes da reunião?" });
    expect(book.chapters.map((c) => c.id)).toEqual(["scene1", "scene2", "scene3", "scene4", "scene5", "scene6"]);
    expect(book.chapters[0]).toMatchObject({ title: "Café frio?", imagePath: path.join(dir, "work", "photo1.png") });
    expect(book.chapters[0]!.videoPath).toBeUndefined();
    expect(book.chapters[1]).toMatchObject({ videoPath: clip, imagePath: path.join(dir, "work", "backdrop.png") });
    // one framing pass for the photo + one backdrop for the clip scenes
    expect(runBinary).toHaveBeenCalledTimes(2);
  });

  it("fails before rendering when a media file is missing", async () => {
    await expect(buildAchadosBook("x", script(), [path.join(dir, "nope.png")], dir)).rejects.toThrow(/não encontrada/);
    expect(runBinary).not.toHaveBeenCalled();
  });
});
