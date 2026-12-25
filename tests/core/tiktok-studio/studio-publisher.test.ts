import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publishVideo, SessionExpiredError, TIMEOUTS, UnconfirmedPublishError, UPLOAD_URL } from "../../../src/core/tiktok-studio/studio-publisher.js";
import { judge, readNotices } from "../../../src/core/tiktok-studio/studio-verdict.js";

const saved = { ...TIMEOUTS };
const aboutToPublish = async () => undefined;

interface Options { landsOn?: string; stuckUpload?: boolean; before?: string; clickFails?: boolean; evaluateFails?: number }

/** Only what publishVideo uses. `afterClick` is what shows up after publishing. */
function fakePage(afterClick: { url?: string; notices?: string }, options: Options = {}) {
  const calls: string[] = [];
  let url = "about:blank";
  let notices = options.before ?? "";
  let evaluateFails = options.evaluateFails ?? 0;
  const page: any = {
    calls,
    goto: async (target: string) => { url = options.landsOn ?? target; },
    url: () => url,
    waitForSelector: async (selector: string, opts: { timeout: number }) => {
      expect(opts.timeout).toBeGreaterThan(0);
      if (options.stuckUpload && selector.includes("info-progress")) throw new Error("Waiting for selector timed out");
    },
    waitForFileChooser: async (opts: { timeout: number }) => {
      expect(opts.timeout).toBeGreaterThan(0);
      return { accept: async (files: string[]) => { calls.push(`arquivo ${files[0]}`); } };
    },
    click: async (selector: string) => {
      if (!selector.includes("post_video_button")) return;
      calls.push("publicar");
      if (options.clickFails) throw new Error("Node is detached");
      url = afterClick.url ?? url;
      notices = afterClick.notices ?? notices;
    },
    evaluate: async () => {
      if (evaluateFails-- > 0) throw new Error("Execution context was destroyed");
      return notices;
    },
  };
  return page;
}

/** `keep` is what remains of the typed text. */
function addEditor(page: any, keep: (typed: string) => string = (typed) => typed) {
  const editor = { innerText: "nome-do-arquivo" };
  page.keys = [];
  page.keyboard = {
    down: async (key: string) => { page.keys.push(key); },
    up: async () => undefined,
    press: async (key: string) => { if (key === "Backspace") editor.innerText = ""; },
    type: async (typed: string) => { editor.innerText += keep(typed); page.calls.push(`legenda ${editor.innerText.trim()}`); },
  };
  page.$eval = async (_selector: string, read: (node: unknown) => string) => read(editor);
}

describe("publishVideo", () => {
  beforeEach(() => { Object.assign(TIMEOUTS, { confirmation: 40, poll: 5 }); });
  afterEach(() => { Object.assign(TIMEOUTS, saved); vi.unstubAllGlobals(); });

  it("resolves when TikTok moves to the content list", async () => {
    const page = fakePage({ url: "https://www.tiktok.com/tiktokstudio/content" });
    await publishVideo(page, "/v/a.mp4", { aboutToPublish });
    expect(page.calls).toEqual(["arquivo /v/a.mp4", "publicar"]);
  });

  it("resolves on a success notice, even when a navigation breaks some reads", async () => {
    await publishVideo(fakePage({ notices: "Seu vídeo foi publicado" }, { evaluateFails: 2 }), "/v/a.mp4", { aboutToPublish });
  });

  it("does not confirm when nothing happens after the click", async () => {
    await expect(publishVideo(fakePage({}), "/v/a.mp4", { aboutToPublish })).rejects.toThrow(UnconfirmedPublishError);
  });

  it("does not take a notice that was there before the click as a confirmation", async () => {
    const before = "Your video has been uploaded";
    await expect(publishVideo(fakePage({}, { before }), "/v/a.mp4", { aboutToPublish })).rejects.toThrow(UnconfirmedPublishError);
    await publishVideo(fakePage({ notices: `${before}\nYour video was published` }, { before }), "/v/a.mp4", { aboutToPublish });
  });

  it("treats an error on the click as unconfirmed, since the click may have landed", async () => {
    await expect(publishVideo(fakePage({}, { clickFails: true }), "/v/a.mp4", { aboutToPublish })).rejects.toThrow(UnconfirmedPublishError);
  });

  it("writes the caption after the upload, then warns the caller right before publishing", async () => {
    const page = fakePage({ notices: "Seu vídeo foi publicado" });
    addEditor(page);
    await publishVideo(page, "/v/a.mp4", { caption: "Receita\r\nde pão #paocaseiro", aboutToPublish: async () => { page.calls.push("avisou"); } });
    expect(page.calls).toEqual(["arquivo /v/a.mp4", "legenda Receita\nde pão #paocaseiro", "avisou", "publicar"]);
  });

  it.each([["darwin", "Meta"], ["win32", "Control"]])("selects the suggested caption with the %s shortcut", async (platform, key) => {
    vi.stubGlobal("process", Object.create(process, { platform: { value: platform } }));
    const page = fakePage({ notices: "publicado" });
    addEditor(page);
    await publishVideo(page, "/v/a.mp4", { caption: "x", aboutToPublish });
    expect(page.keys).toEqual([key]);
  });

  it("never publishes when the editor did not take the caption", async () => {
    const page = fakePage({ notices: "Seu vídeo foi publicado" });
    addEditor(page, (typed) => typed.slice(0, 7));
    const error = await publishVideo(page, "/v/a.mp4", { caption: "Receita de pão", aboutToPublish }).catch((e) => e);
    expect(error.message).toContain('o editor mostra "Receita"');
    expect(error).not.toBeInstanceOf(UnconfirmedPublishError);
    expect(page.calls).not.toContain("publicar");
  });

  it("reports the message shown when TikTok refuses the video", async () => {
    await expect(publishVideo(fakePage({ notices: "Não foi possível publicar.\nTente novamente" }), "/v/a.mp4", { aboutToPublish }))
      .rejects.toThrow("Não foi possível publicar. Tente novamente");
  });

  it("never clicks publish when the upload is stuck", async () => {
    const page = fakePage({}, { stuckUpload: true });
    await expect(publishVideo(page, "/v/a.mp4", { aboutToPublish })).rejects.toThrow("timed out");
    expect(page.calls).not.toContain("publicar");
  });

  it("detects an expired session before touching the page", async () => {
    const page = fakePage({}, { landsOn: "https://www.tiktok.com/login?redirect_url=x" });
    await expect(publishVideo(page, "/v/a.mp4", { aboutToPublish })).rejects.toThrow(SessionExpiredError);
    expect(page.calls).toEqual([]);
  });
});

describe("page notices", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("ignores a content path on another site", () => {
    expect(judge(UPLOAD_URL, "https://example.com/content", "")).toBeNull();
  });

  it("a refusal wins over a success word in the same notice", () => {
    expect(judge(UPLOAD_URL, UPLOAD_URL, "Vídeo não publicado. Tente novamente")).toMatchObject({ done: false });
  });

  it("joins the text of every notice on the page", () => {
    vi.stubGlobal("document", { querySelectorAll: () => [{ innerText: "um" }, { innerText: "dois " }] });
    expect(readNotices()).toBe("um\ndois");
  });
});
