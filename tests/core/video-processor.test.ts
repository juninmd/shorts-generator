import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { processClip } from "../../src/core/video-processor.js";
import type { DownloadedVideo, ShortClip, PipelineConfig } from "../../src/types.js";
import fs from "node:fs";
import { execFile } from "node:child_process";

vi.mock("node:child_process", () => ({
  execFile: vi.fn(),
}));

vi.mock("node:fs", () => ({
  default: {
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
    existsSync: vi.fn().mockReturnValue(true),
    statSync: vi.fn().mockReturnValue({ size: 500 * 1024 }),
  },
}));

vi.mock("../../src/core/ffmpeg-bin.js", () => ({
  probeFormat: vi.fn().mockResolvedValue({ duration: "120" }),
  probeVideoStream: vi.fn().mockResolvedValue({ color_space: "bt709" }),
  ffmpegBin: () => "ffmpeg",
  ffprobeBin: () => "ffprobe",
}));

describe("video-processor", () => {
  const mockConfig = {
    outputDir: "/output",
    verticalWidth: 1080,
    verticalHeight: 1920,
    watermarkText: "Test Watermark",
    videoEncoder: "libx264",
  } as PipelineConfig;

  const mockVideo: DownloadedVideo = {
    id: "vid1",
    filePath: "path/to/video.mp4",
    audioPath: "path/to/audio.wav",
    title: "Video Title",
    url: "https://youtube.com/watch?v=123",
    channelName: "Test Channel",
    channelUrl: "",
    duration: 600,
    publishedAt: "",
    fileSize: 1000,
  };

  const mockClip: ShortClip = {
    id: "clip1",
    videoId: "vid1",
    title: "Short Title",
    description: "Short Desc",
    startTime: 10,
    endTime: 20,
    duration: 10,
    viralScore: 8,
    reason: "good",
    transcript: [],
    words: [],
    hashtags: [],
  };

  // The mocks find no face; keep the crop layout (not the wide fallback) under test here.
  afterEach(() => { delete process.env.WIDE_FALLBACK; });
  beforeEach(() => {
    process.env.WIDE_FALLBACK = "false";
    vi.clearAllMocks();
  });

  describe("processClip", () => {
    it("should resolve and run ffmpeg with correct params", async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);

      vi.mocked(execFile).mockImplementation((file: any, args: any, options: any, callback?: any) => {
        const cb = callback || options || args;
        const probe = {
          format: { duration: "10" },
          streams: [
            { codec_type: "video", codec_name: "h264", width: 1080, height: 1920, r_frame_rate: "30/1" },
            { codec_type: "audio", codec_name: "aac", sample_rate: "48000" },
          ],
        };
        if (typeof cb === "function") {
          cb(null, { stdout: file === "ffprobe" ? JSON.stringify(probe) : "", stderr: "" });
        }
        return {} as any;
      });

      const result = await processClip(mockVideo, mockClip, mockConfig);

      expect(result.id).toBe("clip1");
      expect(result.outputPath).toContain("clip1.mp4");
      expect(result.subtitlePath).toContain("clip1.ass");
      expect(result.status).toBe("completed");

      const execFileCalls = vi.mocked(execFile).mock.calls;
      expect(execFileCalls.length).toBeGreaterThan(0);
      // The speaker-focus detection may run first; locate the ffmpeg render call.
      const ffmpegCall = execFileCalls.find((c) => (c[1] as string[]).includes("-filter_complex"));
      expect(ffmpegCall).toBeDefined();
      const args = ffmpegCall![1] as string[];
      const filterArgIndex = args.indexOf("-filter_complex");
      expect(filterArgIndex).toBeGreaterThan(-1);
      expect(args[filterArgIndex + 1]).toContain("crop=1080:1920");
      expect(args[filterArgIndex + 1]).toContain("ass=");
      expect(args).toContain("[v]");
      expect(args[filterArgIndex + 1]).not.toContain("drawtext");
    });

    it("should handle ffmpeg error events", async () => {
      const configWithoutWatermark = { ...mockConfig, watermarkText: "" };

      vi.mocked(execFile).mockImplementation((file: any, args: any, options: any, callback?: any) => {
        const cb = callback || options || args;
        if (typeof cb === "function") cb(new Error("Test error"), { stdout: "", stderr: "Test error stderr" });
        return {} as any;
      });

      await expect(processClip(mockVideo, mockClip, configWithoutWatermark)).rejects.toThrow("Test error");
    });
  });

});
