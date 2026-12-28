import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import { registerRunRoutes } from "../../src/server/admin-run-routes.js";
import { runPipeline } from "../../src/core/pipeline.js";
import { runQuizPipeline } from "../../src/core/quiz/quiz-pipeline.js";

vi.mock("../../src/core/pipeline.js", () => ({
  runPipeline: vi.fn().mockResolvedValue([])
}));

vi.mock("../../src/core/quiz/quiz-pipeline.js", () => ({
  runQuizPipeline: vi.fn().mockResolvedValue({ quiz: { tema: "t", fato_curioso: "f" }, outputPath: "out" })
}));

describe("Admin Run Routes", () => {
  let app: Hono;
  let mockDeps: any;

  beforeEach(() => {
    app = new Hono();
    mockDeps = {
      runRepository: {
        createRun: vi.fn().mockResolvedValue(undefined),
        updateProgress: vi.fn().mockResolvedValue(undefined),
        completeRun: vi.fn().mockResolvedValue(undefined),
        failRun: vi.fn().mockResolvedValue(undefined),
        listRuns: vi.fn().mockResolvedValue([]),
        countRuns: vi.fn().mockResolvedValue(0),
        getRun: vi.fn()
      },
      resolver: {
        resolveRunConfig: vi.fn().mockResolvedValue({
          channel: { id: "test", name: "test", channelType: "cuts", status: "active" },
          profile: {},
          focuses: [],
          sources: [],
          publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
        })
      }
    };
    registerRunRoutes(app, mockDeps);
  });

  it("POST /channels/:channelId/runs creates cuts run", async () => {
    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(mockDeps.runRepository.createRun).toHaveBeenCalled();
    expect(runPipeline).toHaveBeenCalled();
    expect(mockDeps.runRepository.completeRun).toHaveBeenCalled();
  });

  it("refuses a generated channel, which has its own command and no source to cut", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({ channel: { channelType: "generated" }, publishingAccount: {} });
    expect((await app.request("/channels/test/runs", { method: "POST" })).status).toBe(409);
    expect(mockDeps.runRepository.createRun).not.toHaveBeenCalled();
  });

  it("POST /channels/:channelId/runs fails when cuts mode and quiz channel", async () => {
    process.env.CHANNEL_FLOW_MODE = "cuts";
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { channelType: "quiz" },
      publishingAccount: {}
    });

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(409);
    process.env.CHANNEL_FLOW_MODE = "";
  });

  it("POST /channels/:channelId/runs creates quiz run", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { id: "test", name: "test", channelType: "quiz", status: "active" },
      profile: {},
      focuses: [],
      sources: [],
      publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
    });

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(runQuizPipeline).toHaveBeenCalled();
    expect(mockDeps.runRepository.completeRun).toHaveBeenCalled();
  });

  it("POST /channels/:channelId/runs fails run on error", async () => {
    vi.mocked(runPipeline).mockRejectedValueOnce(new Error("fail"));

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(mockDeps.runRepository.failRun).toHaveBeenCalled();
  });

  it("GET /runs works", async () => {
    const res = await app.request("/runs?channelId=test&limit=10&offset=0");
    expect(res.status).toBe(200);
    expect(mockDeps.runRepository.listRuns).toHaveBeenCalledWith("test", 10, 0);
  });

  it("GET /runs works without query params", async () => {
    const res = await app.request("/runs");
    expect(res.status).toBe(200);
    expect(mockDeps.runRepository.listRuns).toHaveBeenCalledWith(undefined, 20, 0);
  });

  it("GET /runs/:runId returns run if exists", async () => {
    mockDeps.runRepository.getRun.mockResolvedValue({ id: "run1" });
    const res = await app.request("/runs/run1");
    expect(res.status).toBe(200);
  });

  it("GET /runs/:runId returns 404 if missing", async () => {
    mockDeps.runRepository.getRun.mockResolvedValue(null);
    const res = await app.request("/runs/run1");
    expect(res.status).toBe(404);
  });

  it("GET /runs works when offset/limit not provided defaults", async () => {
    const res = await app.request("/runs?channelId=test");
    expect(res.status).toBe(200);
    expect(mockDeps.runRepository.listRuns).toHaveBeenCalledWith("test", 20, 0);
  });

  it("POST /channels/:channelId/runs covers runRepository.updateProgress empty catch when thrown by updateProgress", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { id: "test", name: "test", channelType: "quiz", status: "active" },
      profile: {},
      focuses: [],
      sources: [],
      publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
    });

    mockDeps.runRepository.updateProgress.mockRejectedValueOnce(new Error("db fail"));

    // Mock runQuizPipeline to invoke progress callback
    vi.mocked(runQuizPipeline).mockImplementationOnce(async (cfg, cb) => {
      if (cb) await cb({ stage: "generating_quiz", progress: 50, message: "msg" });
      return { quiz: { tema: "t", fato_curioso: "f" }, outputPath: "out" } as any;
    });

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(mockDeps.runRepository.updateProgress).toHaveBeenCalled();
  });

  it("POST /channels/:channelId/runs fails appropriately when runQuizPipeline throws", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { id: "test", name: "test", channelType: "quiz", status: "active" },
      profile: {},
      focuses: [],
      sources: [],
      publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
    });

    vi.mocked(runQuizPipeline).mockRejectedValueOnce(new Error("quiz pipeline failed"));

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(mockDeps.runRepository.failRun).toHaveBeenCalledWith(expect.any(String), expect.any(Error));
  });

  it("POST /channels/:channelId/runs fails appropriately when runQuizPipeline throws with callback", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { id: "test", name: "test", channelType: "quiz", status: "active" },
      profile: {},
      focuses: [],
      sources: [],
      publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
    });

    vi.mocked(runQuizPipeline).mockImplementationOnce(async (cfg, cb) => {
      // Intentionally simulate a failure during pipeline while passing the callback
      throw new Error("quiz pipeline failed");
    });

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(mockDeps.runRepository.failRun).toHaveBeenCalledWith(expect.any(String), expect.any(Error));
  });

  it("POST /channels/:channelId/runs covers catch in updateProgress for quiz", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { id: "test", name: "test", channelType: "quiz", status: "active" },
      profile: {},
      focuses: [],
      sources: [],
      publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
    });

    mockDeps.runRepository.updateProgress.mockRejectedValueOnce(new Error("db failure"));

    vi.mocked(runQuizPipeline).mockImplementationOnce(async (cfg, cb) => {
      // invoke callback that will throw and hopefully catch
      if (cb) await cb({ stage: "generating_quiz", progress: 0, message: "" });
      return { quiz: { tema: "t", fato_curioso: "f" }, outputPath: "out" } as any;
    });

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    await new Promise(r => setTimeout(r, 10));
    expect(mockDeps.runRepository.updateProgress).toHaveBeenCalled();
  });

  it("POST /channels/:channelId/runs covers runPipeline progress callback and catch", async () => {
    mockDeps.resolver.resolveRunConfig.mockResolvedValueOnce({
      channel: { id: "test", name: "test", channelType: "cuts", status: "active" },
      profile: {},
      focuses: [],
      sources: [],
      publishingAccount: { accountId: "acc", provider: "yt", accountIdentifier: "id", token: "tok" }
    });

    mockDeps.runRepository.updateProgress.mockRejectedValueOnce(new Error("db fail"));

    // Mock runPipeline to invoke progress callback
    vi.mocked(runPipeline).mockImplementationOnce(async (cfg, cb) => {
      if (cb) cb({ stage: "analyzing" as any, progress: 50, message: "msg" });
      return [];
    });

    const res = await app.request("/channels/test/runs", { method: "POST" });
    expect(res.status).toBe(202);

    // allow async pipeline to run
    await new Promise(r => setTimeout(r, 10));

    expect(mockDeps.runRepository.updateProgress).toHaveBeenCalled();
  });

  describe("GET /runs paging bounds", () => {
    const lastCall = () => mockDeps.runRepository.listRuns.mock.calls.at(-1);

    it("never passes NaN to the DB for a non-numeric limit", async () => {
      const res = await app.request("/runs?limit=abc");
      expect(res.status).toBe(200);
      const [, limit] = lastCall();
      expect(Number.isInteger(limit)).toBe(true);
      expect(limit).toBe(20);
    });

    it("clamps a negative limit to 1", async () => {
      await app.request("/runs?limit=-1");
      expect(lastCall()[1]).toBe(1);
    });

    it("clamps limit=0 to 1", async () => {
      await app.request("/runs?limit=0");
      expect(lastCall()[1]).toBe(1);
    });

    it("caps an oversized limit at 100", async () => {
      await app.request("/runs?limit=1000000");
      expect(lastCall()[1]).toBe(100);
    });

    it("floors a fractional limit to an integer", async () => {
      await app.request("/runs?limit=2.7");
      expect(lastCall()[1]).toBe(2);
    });

    it("clamps a negative offset to 0", async () => {
      await app.request("/runs?offset=-5");
      expect(lastCall()[2]).toBe(0);
    });

    it("never passes NaN to the DB for a non-numeric offset", async () => {
      await app.request("/runs?offset=xyz");
      expect(lastCall()[2]).toBe(0);
    });

    it("keeps valid paging values unchanged", async () => {
      await app.request("/runs?limit=50&offset=100");
      expect(lastCall()).toEqual([undefined, 50, 100]);
    });
  });
});
