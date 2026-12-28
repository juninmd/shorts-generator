import { describe, it, expect, vi, beforeEach } from "vitest";
import { processVideo } from "../../src/core/pipeline-video-processor.js";
import { analyzeTranscript } from "../../src/core/analyzer.js";
import { downloadAudioOnly, downloadVideoSection, cleanupVideo } from "../../src/core/youtube.js";
import { loadBrandVocabulary } from "../../src/core/brand-vocabulary.js";
import { computeAudioSignals } from "../../src/core/audio-signals.js";
import { transcribeVideo } from "../../src/core/transcriber.js";
import { processClip, getFileStartTime } from "../../src/core/video-processor.js";
import { sendToTelegram, sendSummary } from "../../src/core/telegram.js";
import { generateYoutubeMetadata, uploadToYouTube, addCommentToVideo, buildEngagementComment, extractYouTubeVideoId } from "../../src/core/youtube.service.js";
import { isDailyLimitReachedAsync, incrementDailyUploadCountAsync } from "../../src/core/state.js";
import { enqueueYoutubeUpload } from "../../src/core/queue.js";
import { enqueueSocialPosts } from "../../src/core/social-queue.js";
import { logger } from "../../src/core/logger.js";
import { submitForApproval } from "../../src/core/approval/approval-submit.js";
import { recordChannelActivity } from "../../src/core/approval/channel-activity.js";
import type { VideoInfo, PipelineConfig } from "../../src/types.js";

vi.mock("../../src/core/youtube.js");
vi.mock("../../src/core/transcriber.js");
vi.mock("../../src/core/analyzer.js");
vi.mock("../../src/core/audio-signals.js");
vi.mock("../../src/core/brand-vocabulary.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/core/brand-vocabulary.js")>()),
  loadBrandVocabulary: vi.fn(() => []),
}));
vi.mock("../../src/core/video-processor.js");
vi.mock("../../src/core/telegram.js");
vi.mock("../../src/core/youtube.service.js");
vi.mock("../../src/core/state.js");
vi.mock("../../src/core/queue.js");
vi.mock("../../src/core/social-queue.js", () => ({ enqueueSocialPosts: vi.fn().mockResolvedValue(0) }));

vi.mock("../../src/core/approval/approval-submit.js", () => ({ submitForApproval: vi.fn() }));
vi.mock("../../src/core/approval/channel-activity.js", () => ({ recordChannelActivity: vi.fn() }));

describe("processVideo (pipeline-video-processor)", () => {
  const mockVideoInfo: VideoInfo = {
    id: "vid1",
    url: "http://youtube.com/watch?v=vid1",
    title: "Test Video",
    channelName: "Test Channel",
    duration: 120,
    downloadPath: "/tmp/vid1.mp4",
  };
  const mockConfig: PipelineConfig = {
    keepTempFiles: false,
    dailyUploadLimit: 5,
    whisperModel: "small",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENABLE_YOUTUBE = "false";
    process.env.DEFER_UPLOADS = "false";

    vi.mocked(downloadAudioOnly).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(transcribeVideo).mockResolvedValue([{ start: 0, end: 10, text: "hello" }]);
    vi.mocked(generateYoutubeMetadata).mockResolvedValue({
      title: "Title",
      description: "Desc",
      tags: ["tags"],
    });
    vi.mocked(sendSummary).mockResolvedValue();
    vi.mocked(cleanupVideo).mockReturnValue();
  });

  it("hands the audio energy signals to the analyzer", async () => {
    const signals = { rmsPerSecond: [-20] };
    vi.mocked(computeAudioSignals).mockResolvedValue(signals);
    vi.mocked(analyzeTranscript).mockResolvedValue([]);
    await processVideo(mockVideoInfo, mockConfig);
    expect(computeAudioSignals).toHaveBeenCalledWith("/tmp/vid1.mp4");
    expect(analyzeTranscript).toHaveBeenCalledWith(expect.anything(), "Test Video", "Test Channel", expect.objectContaining({ sourceBrief: expect.stringContaining("Test Video") }), signals);
  });

  it("applies the brand vocabulary to the transcript before analysis", async () => {
    vi.mocked(loadBrandVocabulary).mockReturnValueOnce(["Kubernetes"]);
    vi.mocked(transcribeVideo).mockResolvedValueOnce({
      videoId: "vid1", duration: 10, language: "pt", fullText: "kubernets",
      segments: [{ start: 0, end: 10, text: "kubernets" }], words: [{ word: "kubernets", start: 0, end: 1 }],
    } as any);
    vi.mocked(analyzeTranscript).mockResolvedValue([]);
    await processVideo(mockVideoInfo, mockConfig);
    expect(vi.mocked(analyzeTranscript).mock.calls.at(-1)![0].fullText).toBe("Kubernetes");
  });

  describe("social posts", () => {
    const setup = () => {
      vi.mocked(analyzeTranscript).mockResolvedValue([{ id: "clip1", startTime: 0, endTime: 10, title: "T", viralScore: 9, reason: "R", duration: 10 } as any]);
      vi.mocked(downloadVideoSection).mockResolvedValue({ ...mockVideoInfo, audioPath: "a", filePath: "/tmp/v.mp4", fileSize: 1 } as any);
      vi.mocked(getFileStartTime).mockResolvedValue(0);
      vi.mocked(processClip).mockResolvedValue({ id: "clip1", clip: {} as any, outputPath: "/out/clip1.mp4", subtitlePath: "s", originalVideoUrl: "u", originalVideoTitle: "t", channelName: "c", status: "completed", createdAt: "n" });
      vi.mocked(sendToTelegram).mockResolvedValue(1);
    };

    it("queues posts for the extra platforms with the generated metadata", async () => {
      setup();
      await processVideo(mockVideoInfo, mockConfig);
      expect(enqueueSocialPosts).toHaveBeenCalledWith(
        expect.objectContaining({ id: "clip1" }), { title: "Title", description: "Desc", tags: ["tags"] }, mockConfig,
      );
    });

    it("on a manual channel the owner decides: nothing is uploaded, queued or posted", async () => {
      setup();
      process.env.ENABLE_YOUTUBE = "true";
      await processVideo(mockVideoInfo, { ...mockConfig, managedRun: { channelId: "c1", approvalMode: "manual" } as any });
      expect(submitForApproval).toHaveBeenCalledWith(expect.objectContaining({ channelId: "c1", flow: "cuts", title: "Title", videoPath: "/out/clip1.mp4" }), expect.anything());
      expect(recordChannelActivity).toHaveBeenCalledWith("c1");
      for (const publish of [uploadToYouTube, enqueueYoutubeUpload, enqueueSocialPosts, sendToTelegram]) expect(publish).not.toHaveBeenCalled();
    });

    it("still sends to Telegram when queueing the posts fails", async () => {
      setup();
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined as any);
      vi.mocked(enqueueSocialPosts).mockRejectedValueOnce(new Error("redis down"));
      const res = await processVideo(mockVideoInfo, mockConfig);
      expect(sendToTelegram).toHaveBeenCalled();
      expect(res.errors).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ error: "redis down" }), "Falha ao enfileirar posts sociais");
      warn.mockRestore();
    });

    it("reports non-Error failures too", async () => {
      setup();
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined as any);
      vi.mocked(enqueueSocialPosts).mockRejectedValueOnce("plain");
      await processVideo(mockVideoInfo, mockConfig);
      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ error: "plain" }), "Falha ao enfileirar posts sociais");
      warn.mockRestore();
    });
  });

  it("handles video with no clips found", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([]);
    const res = await processVideo(mockVideoInfo, mockConfig);
    expect(res.shorts).toHaveLength(0);
    expect(cleanupVideo).toHaveBeenCalledWith("vid1", mockConfig);
  });

  it("handles non-preserved timestamps (seekOffset calculation)", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 15, endTime: 25, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(30);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(processClip).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ startTime: 2, endTime: 12 }),
      expect.anything()
    );
  });

  it("handles missing msgId from telegram", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(undefined as any);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(res.shorts[0]?.telegramMessageId).toBeUndefined();
  });

  it("renders clips sequentially when clipConcurrency is 1", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue(
      [1, 2, 3].map((i) => ({
        id: `clip${i}`, startTime: i * 20, endTime: i * 20 + 10,
        title: `T${i}`, viralScore: 10, reason: "R", duration: 10,
      })),
    );
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    let inFlight = 0;
    let peakInFlight = 0;
    vi.mocked(processClip).mockImplementation(async (clip) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return {
        id: clip.id,
        clip: {} as any,
        outputPath: `/out/${clip.id}.mp4`,
        subtitlePath: `/out/${clip.id}.ass`,
        originalVideoUrl: "url",
        originalVideoTitle: "Title",
        channelName: "channel",
        status: "completed",
        createdAt: "now",
      };
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    const res = await processVideo(mockVideoInfo, { ...mockConfig, clipConcurrency: 1 }, vi.fn());

    expect(res.shorts).toHaveLength(3);
    expect(peakInFlight).toBe(1);
  });

  it("handles non-Error objects thrown during clip send", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockRejectedValue("String Error");

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain("String Error");
  });

  it("handles non-Error objects thrown during clip process", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockRejectedValue("String Error Process");

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain("String Error Process");
  });

  it("processes and uploads shorts correctly", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(uploadToYouTube).mockResolvedValue("https://youtube.com/watch?v=123");
    vi.mocked(extractYouTubeVideoId).mockReturnValue("123");
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    process.env.ENABLE_YOUTUBE = "true";
    process.env.DEFER_UPLOADS = "false";

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(res.shorts[0]?.telegramMessageId).toBe(123);
    expect(uploadToYouTube).toHaveBeenCalled();
    expect(addCommentToVideo).toHaveBeenCalledWith("123", "comment", mockConfig);
  });

  it("handles video with no clips found and keepTempFiles true", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([]);
    const res = await processVideo(mockVideoInfo, { ...mockConfig, keepTempFiles: true }, vi.fn());
    expect(res.shorts).toHaveLength(0);
    expect(cleanupVideo).not.toHaveBeenCalled();
  });

  it("processes video without cleaning temp files when keepTempFiles is true", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    const res = await processVideo(mockVideoInfo, { ...mockConfig, keepTempFiles: true }, vi.fn());
    expect(res.shorts).toHaveLength(1);
    expect(cleanupVideo).not.toHaveBeenCalled();
  });

  it("processes and uploads shorts without defer uploads and not reached daily limits, no videoId for comment", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(uploadToYouTube).mockResolvedValue("https://youtube.com/"); // Emulate video id empty
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    process.env.ENABLE_YOUTUBE = "true";
    process.env.DEFER_UPLOADS = "false";

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(res.shorts[0]?.telegramMessageId).toBe(123);
    expect(uploadToYouTube).toHaveBeenCalled();
    expect(incrementDailyUploadCountAsync).toHaveBeenCalled();
  });

  it("processes and uploads shorts with telegram failure", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(true);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockRejectedValue(new Error("Telegram Fail"));
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    process.env.ENABLE_YOUTUBE = "true";
    process.env.DEFER_UPLOADS = "false";

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
  });

  it("handles night generation", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    process.env.ENABLE_YOUTUBE = "true";
    process.env.DEFER_UPLOADS = "true";

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(enqueueYoutubeUpload).toHaveBeenCalled();
  });

  it("handles processing errors", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockRejectedValue(new Error("Fail"));

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());
    expect(res.errors).toHaveLength(1);
  });

  it("handles processing errors with clip error", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockRejectedValue(new Error("Fail Clip"));

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());
    expect(res.errors).toHaveLength(1);
  });

  it("handles fatal errors", async () => {
    vi.mocked(analyzeTranscript).mockRejectedValue(new Error("Fatal"));

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());
    expect(res.errors).toHaveLength(1);
    expect(cleanupVideo).toHaveBeenCalled();
  });

  it("handles fatal errors without temp files cleanup", async () => {
    vi.mocked(analyzeTranscript).mockRejectedValue(new Error("Fatal"));

    const res = await processVideo(mockVideoInfo, { ...mockConfig, keepTempFiles: true }, vi.fn());
    expect(res.errors).toHaveLength(1);
    expect(cleanupVideo).not.toHaveBeenCalled();
  });

  it("processes and uploads shorts without youtube metadata failing", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(generateYoutubeMetadata).mockRejectedValue(new Error("Fail Meta"));
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(true);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    process.env.ENABLE_YOUTUBE = "true";
    process.env.DEFER_UPLOADS = "false";

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
  });

  it("handles maxShorts limit", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" },
      { id: "clip2", startTime: 10, endTime: 20, title: "T2", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P2" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn(), 1);
    expect(res.shorts).toHaveLength(1);
  });

  it("processes and uploads shorts without uploadToYouTube resolving and youtube queueing", async () => {
    vi.mocked(analyzeTranscript).mockResolvedValue([
      { id: "clip1", startTime: 0, endTime: 10, title: "T1", viralScore: 100, reason: "R1", duration: 10, presentationTitle: "P1" }
    ]);
    vi.mocked(downloadVideoSection).mockResolvedValue({
      ...mockVideoInfo,
      audioPath: "/tmp/vid1.wav",
      filePath: "/tmp/vid1.mp4",
      fileSize: 1000,
    });
    vi.mocked(getFileStartTime).mockResolvedValue(0);
    vi.mocked(processClip).mockResolvedValue({
      id: "clip1",
      clip: {} as any,
      outputPath: "/out/clip1.mp4",
      subtitlePath: "/out/clip1.ass",
      originalVideoUrl: "url",
      originalVideoTitle: "Title",
      channelName: "channel",
      status: "completed",
      createdAt: "now"
    });
    vi.mocked(isDailyLimitReachedAsync).mockResolvedValue(false);
    vi.mocked(uploadToYouTube).mockResolvedValue(undefined);
    vi.mocked(enqueueYoutubeUpload).mockResolvedValue();
    vi.mocked(sendToTelegram).mockResolvedValue(123);
    vi.mocked(buildEngagementComment).mockReturnValue("comment");

    process.env.ENABLE_YOUTUBE = "true";
    process.env.DEFER_UPLOADS = "false";

    const res = await processVideo(mockVideoInfo, mockConfig, vi.fn());

    expect(res.shorts).toHaveLength(1);
    expect(enqueueYoutubeUpload).toHaveBeenCalled();
  });

  it("progresses transcribe properly", async () => {
      vi.mocked(analyzeTranscript).mockResolvedValue([]);

      let progressCb: any = null;
      vi.mocked(transcribeVideo).mockImplementation((_audio, opts) => {
          progressCb = opts.onProgress;
          return Promise.resolve([{ start: 0, end: 10, text: "hello" }]);
      });

      const pCb = vi.fn();
      const resPromise = processVideo(mockVideoInfo, mockConfig, pCb);

      // Wait for it to call transcribeVideo
      await new Promise(r => setTimeout(r, 100));

      if (progressCb) {
          progressCb(50);
          progressCb(100);
      }

      await resPromise;

      expect(pCb).toHaveBeenCalledWith(expect.objectContaining({
          stage: "transcribing",
          progress: 30
      }));
  });
});
