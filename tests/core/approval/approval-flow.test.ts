import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sendVideo: vi.fn(), sendText: vi.fn(), rename: vi.fn(), stat: vi.fn(() => ({ size: 10 })), mkdir: vi.fn(), rm: vi.fn(), ffmpeg: vi.fn(),
  upload: vi.fn(), limit: vi.fn(), count: vi.fn(), comment: vi.fn(), managed: vi.fn(), pool: vi.fn(), bible: vi.fn(),
}));
vi.mock("../../../src/core/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../src/core/telegram-client.js", () => ({ sendTelegramVideo: m.sendVideo, sendTelegramText: m.sendText }));
vi.mock("../../../src/core/retry-backoff.js", () => ({ withRetry: (work: () => unknown) => work() }));
vi.mock("../../../src/core/ffmpeg-run.js", () => ({ runFfmpeg: m.ffmpeg }));
vi.mock("../../../src/core/youtube.service.js", () => ({ uploadToYouTube: m.upload }));
vi.mock("../../../src/core/state.js", () => ({ isDailyLimitReachedAsync: m.limit, incrementDailyUploadCountAsync: m.count }));
vi.mock("../../../src/core/youtube-comment.service.js", () => ({
  addCommentToVideo: m.comment, extractYouTubeVideoId: (url: string) => url.split("/").at(-1) || null,
}));
vi.mock("../../../src/core/managed-config.js", () => ({ loadManagedConfig: m.managed }));
vi.mock("../../../src/core/faceless/bible-approval.js", () => ({ startBibleApproval: m.bible }));
vi.mock("../../../src/core/control-plane-db.js", async (original) => ({ ...(await original<object>()), getOptionalPool: m.pool }));
vi.mock("node:fs", async (original) => {
  const actual = await original<typeof import("node:fs")>();
  const fs = { ...actual, renameSync: m.rename, statSync: m.stat, mkdirSync: m.mkdir, rmSync: m.rm };
  return { ...fs, default: fs };
});

import { buildApprovalCaption, buildDecisionKeyboard } from "../../../src/core/approval/approval-card.js";
import { discardFiles, fileForTelegram, keepForApproval, previewKbps, TELEGRAM_MAX_BYTES } from "../../../src/core/approval/approval-files.js";
import { registerVideoApproval } from "../../../src/core/approval/approval-handlers.js";
import { EXPIRE_AFTER_MS, RESEND_AFTER_MS, runApprovalMaintenance, STUCK_PUBLISH_MS, STUCK_REDO_MS, TEXT_CARD_AFTER_MS } from "../../../src/core/approval/approval-maintenance.js";
import { publishApprovedVideo, publishGenerated } from "../../../src/core/approval/approval-publish.js";
import { startApprovals } from "../../../src/core/approval/approval-server.js";
import { refusal } from "../../../src/core/approval/approvers.js";
import { ApprovalStore } from "../../../src/core/approval/approval-store.js";
import { approvalTarget, submitForApproval } from "../../../src/core/approval/approval-submit.js";
import { deliverVideo } from "../../../src/core/approval/deliver-video.js";
import { UploadUnconfirmedError } from "../../../src/core/youtube-upload-error.js";
import { addChannel, testDb, video } from "./helpers.js";

const config = { outputDir: "/out", telegramBotToken: "t", telegramChatId: "42", dailyUploadLimit: 5 } as never;
const callbacks = (keyboard: { inline_keyboard: { callback_data?: string }[][] }) => keyboard.inline_keyboard.flat().map((b) => b.callback_data);

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
  vi.stubEnv("TELEGRAM_CHAT_ID", "");
  vi.stubEnv("TELEGRAM_APPROVER_IDS", "");
  m.stat.mockReturnValue({ size: 10 });
  for (const mock of [m.sendVideo, m.sendText, m.ffmpeg, m.comment, m.count]) mock.mockReset().mockResolvedValue(undefined);
  m.limit.mockResolvedValue(false);
  m.upload.mockReset().mockResolvedValue("https://youtube.com/shorts/abc");
  m.managed.mockResolvedValue(config);
});

describe("approval card", () => {
  it("shows problems and paid promotion, escapes the title and fits Telegram's limit", () => {
    const caption = buildApprovalCaption(video({ flow: "x", channelName: "Canal", warnings: ["Sem voz"], commentText: "a".repeat(3000), upload: { paidPromotion: true } }));
    expect(caption).toContain("⚠️ <b>Sem voz</b>");
    expect(caption).toContain("promoção paga");
    expect(caption).toContain("Título &lt;b&gt;");
    expect(caption.length).toBeLessThanOrEqual(1024);
    expect(buildApprovalCaption(video())).toContain("antonio-code");
    expect(buildApprovalCaption(video({ description: "Fonte: https://github.com/a/b\nfim" }))).toContain("🔗 https://github.com/a/b\n");
  });

  it("offers Refazer only when the flow can make another take", () => {
    expect(callbacks(buildDecisionKeyboard("i", false) as never)).toEqual(["apv:pub:i", "apv:rej:i"]);
    expect(callbacks(buildDecisionKeyboard("i", true) as never)).toContain("apv:redo:i");
  });
});

describe("kept files", () => {
  it("makes a light copy only when Telegram would refuse the original", async () => {
    const kept = keepForApproval("i", video(), "/out");
    expect(await fileForTelegram(kept)).toBe("/out/approvals/i.mp4");
    expect(m.ffmpeg).not.toHaveBeenCalled();
    m.stat.mockReturnValue({ size: 60 * 1024 * 1024 });
    expect(await fileForTelegram(kept)).toBe("/out/approvals/i.preview.mp4");
    discardFiles(kept);
    expect(m.rm.mock.calls.map(([file]) => file)).toEqual(["/out/approvals/i.mp4", "/out/approvals/i.preview.mp4"]);
  });

  it.each([30, 150, 300, 900])("a %i s preview still fits what Telegram accepts", (seconds) => {
    expect(((previewKbps(seconds) + 128) * 1000 * seconds) / 8).toBeLessThan(TELEGRAM_MAX_BYTES);
    expect(previewKbps(seconds)).toBeGreaterThan(200);
  });
});

describe("submitForApproval", () => {
  it("prefers the owner's bot over the channel's own Telegram account", () => {
    expect(approvalTarget(config, { TELEGRAM_BOT_TOKEN: "owner", TELEGRAM_CHAT_ID: "1" })).toEqual({ token: "owner", chatId: "1" });
    expect(approvalTarget(config, {})).toEqual({ token: "t", chatId: "42" });
    expect(approvalTarget({ telegramBotToken: "t" } as never, {})).toBeNull();
  });

  it("refuses to drop a video silently when there is no database or no chat", async () => {
    await expect(submitForApproval(video(), config, null)).rejects.toThrow("DATABASE_URL");
    await expect(submitForApproval(video(), { outputDir: "/out" } as never, await testDb())).rejects.toThrow("TELEGRAM_BOT_TOKEN");
  });

  it("waits for a decision once the card is in the chat, and stays queued when Telegram is down", async () => {
    const db = await testDb();
    const store = new ApprovalStore(db);
    const ok = await submitForApproval(video(), config, db);
    expect((await store.get(ok.id))!.status).toBe("pending");
    expect(m.sendVideo).toHaveBeenCalledWith("t", "42", ok.video.videoPath, expect.objectContaining({ caption: expect.any(String) }));
    for (const failure of [new Error("502"), "502"]) {
      m.sendVideo.mockRejectedValueOnce(failure);
      const lost = await submitForApproval(video(), config, db);
      expect((await store.get(lost.id))!.status).toBe("queued");
    }
  });
});

describe("submitForApproval when something breaks", () => {
  it("puts the video back when it cannot be recorded, so the run can still use it", async () => {
    const db = await testDb();
    const broken = { ...db, query: (sql: string, values?: unknown[]) => (sql.startsWith("INSERT INTO video") ? Promise.reject(new Error("db down")) : db.query(sql, values as never)) };
    await expect(submitForApproval(video(), config, broken as never)).rejects.toThrow("db down");
    const [kept, original] = m.rename.mock.calls.at(-1)!;
    expect([kept, original]).toEqual([expect.stringContaining("/out/approvals/"), "/out/v.mp4"]);
  });

  it("asks what happened instead of offering Publicar when YouTube may already have the video", async () => {
    const db = await testDb();
    const { id } = await submitForApproval(video({ unconfirmed: true }), config, db);
    expect((await new ApprovalStore(db).get(id))!.status).toBe("unconfirmed");
    expect(callbacks(m.sendVideo.mock.lastCall![3].reply_markup)).toEqual([`apv:live:${id}`, `apv:again:${id}`]);
  });
});

describe("publishGenerated", () => {
  it("uploads with the video's own options, counts it and comments", async () => {
    await expect(publishApprovedVideo(video({ channelId: "global", flow: "animated" }))).rejects.toThrow("--managed-channel");
    expect(m.managed).not.toHaveBeenCalled();
    await expect(publishApprovedVideo(video({ upload: { categoryId: "28" } }))).resolves.toContain("abc");
    expect(m.upload).toHaveBeenCalledWith("/out/v.mp4", "Título <b>", "d", config, ["a"], { categoryId: "28", ignoreEnableFlag: true, throwIfUnconfirmed: true });
    expect(m.count).toHaveBeenCalledWith("antonio-code");
    expect(m.comment).toHaveBeenCalledWith("abc", "pergunta?", config);
  });

  it("stops at the daily limit and when YouTube refuses", async () => {
    m.limit.mockResolvedValueOnce(true);
    await expect(publishGenerated(video(), config)).rejects.toThrow("limite diário");
    expect(m.upload).not.toHaveBeenCalled();
    m.upload.mockResolvedValueOnce(null);
    await expect(publishGenerated(video(), config)).rejects.toThrow("nada foi publicado");
  });

  it("does not let the daily bible video use a slot of the cuts of the same channel", async () => {
    await publishGenerated(video({ flow: "bible" }), config);
    expect(m.count).not.toHaveBeenCalled();
  });

  it("reports success when only the comment failed, or the owner would send the video twice", async () => {
    m.comment.mockRejectedValueOnce(new Error("403"));
    await expect(publishGenerated(video(), config)).resolves.toContain("abc");
    m.count.mockRejectedValueOnce("x");
    await expect(publishGenerated(video(), config)).resolves.toContain("abc");
    m.comment.mockClear();
    await publishGenerated(video({ commentText: "" }), config);
    expect(m.comment).not.toHaveBeenCalled();
  });
});

describe("deliverVideo", () => {
  const auto = { ...(config as object), managedRun: { approvalMode: "auto" } } as never;

  it("publishes by itself only on an automatic channel with a clean video", async () => {
    const db = await testDb();
    m.pool.mockReturnValue(db);
    expect(await deliverVideo(video(), auto)).toEqual({ outcome: "published", reference: "https://youtube.com/shorts/abc" });
    expect((await deliverVideo(video(), config)).outcome).toBe("waiting");
    m.upload.mockClear();
    expect((await deliverVideo(video({ warnings: ["Sem voz"] }), auto)).outcome).toBe("waiting");
    expect(m.upload).not.toHaveBeenCalled();
  });

  it("asks the owner when the automatic upload fails", async () => {
    const db = await testDb();
    m.pool.mockReturnValue(db);
    for (const failure of [new Error("quota"), "quota"]) {
      m.upload.mockRejectedValueOnce(failure);
      const { reference } = await deliverVideo(video(), auto);
      expect((await new ApprovalStore(db).get(reference))!.video.warnings).toEqual(["Publicação automática falhou: quota"]);
    }
  });
});

describe("automatic upload without an answer", () => {
  it("never offers a plain Publicar for a video that may be live", async () => {
    const db = await testDb();
    m.pool.mockReturnValue(db);
    m.upload.mockRejectedValueOnce(new UploadUnconfirmedError());
    const { reference } = await deliverVideo(video(), { ...(config as object), managedRun: { approvalMode: "auto" } } as never);
    expect((await new ApprovalStore(db).get(reference))!.status).toBe("unconfirmed");
  });
});

describe("decision buttons", () => {
  const ctxFor = (action: string, id = "a", chat: number | null = 42) => ({
    match: [`apv:${action}:${id}`, action, id], chat: chat === null ? undefined : { id: chat },
    answerCallbackQuery: vi.fn().mockResolvedValue(true), editMessageReplyMarkup: vi.fn().mockResolvedValue(true), reply: vi.fn().mockResolvedValue({}),
  });
  async function setup() {
    const store = new ApprovalStore(await testDb());
    await store.create("a", video({ redo: ["--flow", "dev"] }));
    await store.move("a", "queued", "pending");
    let handler!: (ctx: unknown) => Promise<void>;
    const publish = vi.fn().mockResolvedValue("https://y/1");
    registerVideoApproval({ callbackQuery: (_: RegExp, h: typeof handler) => { handler = h; } } as never, { chatId: "42", store, publish });
    return { store, publish, click: (ctx: object) => handler(ctx) };
  }

  it("ignores strangers and unknown videos", async () => {
    const { publish, click } = await setup();
    for (const [ctx, text] of [[ctxFor("pub", "a", 7), "Não autorizado"], [ctxFor("pub", "a", null), "Não autorizado"], [ctxFor("pub", "z"), "Vídeo não encontrado"]] as const) {
      await click(ctx);
      expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text });
    }
    expect(publish).not.toHaveBeenCalled();
  });

  it("in a group only the listed people decide, and nobody does while there is no list", async () => {
    const press = (from: number, chat = -100) => ({ chat: { id: chat }, from: { id: from } });
    expect(refusal(press(1), "-100", false, {})).toContain("seu id: 1");
    expect(refusal(press(1), "-100", false, { TELEGRAM_APPROVER_IDS: "1, 2" })).toBeNull();
    // The bible channel in production approves from its chat today and must not stop.
    expect(refusal(press(1), "-100", true, {})).toBeNull();
    expect(refusal(press(3), "-100", true, { TELEGRAM_APPROVER_IDS: "1, 2" })).toBe("Não autorizado");
    expect(refusal(press(3, 42), "42", false, { TELEGRAM_APPROVER_IDS: "1" })).toBe("Não autorizado");
  });

  it("publishes once even when the button is tapped twice", async () => {
    const { store, publish, click } = await setup();
    const second = ctxFor("pub");
    await Promise.all([click(ctxFor("pub")), click(second)]);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(await store.get("a")).toMatchObject({ status: "published", youtubeUrl: "https://y/1" });
    expect(m.rm).toHaveBeenCalled();
  });

  it("gives the buttons back when the upload fails, keeping the file", async () => {
    const { store, publish, click } = await setup();
    for (const failure of [new Error("quota"), "quota"]) {
      publish.mockRejectedValueOnce(failure);
      const ctx = ctxFor("pub");
      ctx.answerCallbackQuery.mockRejectedValueOnce(new Error("query is too old"));
      await click(ctx);
      expect((await store.get("a"))!.status).toBe("pending");
      expect(callbacks(ctx.editMessageReplyMarkup.mock.lastCall![0].reply_markup)).toContain("apv:redo:a");
      expect(ctx.reply).toHaveBeenLastCalledWith("❌ Falha ao publicar: quota");
    }
    expect(m.rm).not.toHaveBeenCalled();
  });

  it("asks before sending again when the upload got no answer", async () => {
    const { store, publish, click } = await setup();
    publish.mockRejectedValueOnce(new UploadUnconfirmedError());
    const ctx = ctxFor("pub");
    await click(ctx);
    expect((await store.get("a"))!.status).toBe("unconfirmed");
    expect(callbacks(ctx.editMessageReplyMarkup.mock.lastCall![0].reply_markup)).toEqual(["apv:live:a", "apv:again:a"]);
    expect(m.rm).not.toHaveBeenCalled();
  });

  it.each([["rej", "rejected", 2], ["redo", "redo", 0]])("%s never publishes; only a discard deletes the file", async (action, status, deleted) => {
    const { store, publish, click } = await setup();
    await click(ctxFor(action));
    expect((await store.get("a"))!.status).toBe(status);
    expect(publish).not.toHaveBeenCalled();
    expect(m.rm).toHaveBeenCalledTimes(deleted);
  });

  it("after an interrupted upload, only the owner decides whether to send again", async () => {
    const { store, publish, click } = await setup();
    await store.move("a", "pending", "unconfirmed");
    const early = ctxFor("pub");
    await click(early);
    expect(early.answerCallbackQuery).toHaveBeenCalledWith({ text: "Já tratado" });
    await click(ctxFor("again"));
    expect(publish).toHaveBeenCalledTimes(1);
  });
});

describe("maintenance", () => {
  it("resends lost cards, questions interrupted uploads, expires old videos and warns about idle channels", async () => {
    const db = await testDb();
    let now = Date.now() - EXPIRE_AFTER_MS - 1000;
    const past = new ApprovalStore(db, () => new Date(now));
    await past.create("pend", video());
    await past.move("pend", "queued", "pending");
    now = Date.now() - STUCK_PUBLISH_MS - 1000;
    await past.create("cut", video());
    await past.move("cut", "queued", "publishing");
    now = Date.now() - RESEND_AFTER_MS - 1000;
    await past.create("lost", video());
    await addChannel(db, "a");
    await db.query("INSERT INTO channel_activity (channel_id, last_generated_at, idle_after_hours, alerted_at) VALUES ('a','2026-01-01T00:00:00Z',26,NULL)");
    const store = new ApprovalStore(db);
    const deps = { store, db, target: { token: "t", chatId: "42" } };
    m.sendText.mockRejectedValueOnce(new Error("502"));
    await runApprovalMaintenance(deps);
    expect((await store.get("cut"))!.status).toBe("publishing");
    expect((await store.get("lost"))!.status).toBe("pending");
    expect((await store.get("pend"))!.status).toBe("expired");
    await runApprovalMaintenance(deps);
    expect((await store.get("cut"))!.status).toBe("unconfirmed");
    const sent = m.sendText.mock.calls.map((call) => call[2] as string).join("\n");
    expect(sent).toContain("Canal a");
    expect(sent).toContain("Vencido");
    expect(sent).toContain("interrompido");
    expect(m.upload).not.toHaveBeenCalled();
  });

  it("one file Telegram refuses does not hold back the others, and ends up as a text card", async () => {
    const db = await testDb();
    let now = Date.now() - TEXT_CARD_AFTER_MS - 1000;
    const past = new ApprovalStore(db, () => new Date(now));
    await past.create("old", video());
    now = Date.now() - RESEND_AFTER_MS - 1000;
    await past.create("recent", video());
    await past.create("fine", video());
    m.sendVideo.mockRejectedValueOnce(new Error("413")).mockRejectedValueOnce(new Error("413"));
    const store = new ApprovalStore(db);
    await runApprovalMaintenance({ store, db, target: { token: "t", chatId: "42" } });
    const states = await Promise.all(["old", "recent", "fine"].map(async (id) => (await store.get(id))!.status));
    expect(states).toEqual(["pending", "queued", "pending"]);
    expect(callbacks(m.sendText.mock.lastCall![3].reply_markup)).toContain("apv:rej:old");
  });

  it("brings the kept version back when the job died while making a new take", async () => {
    const db = await testDb();
    const past = new ApprovalStore(db, () => new Date(Date.now() - STUCK_REDO_MS - 1000));
    await past.create("a", video());
    await past.move("a", "queued", "redoing");
    const store = new ApprovalStore(db);
    await runApprovalMaintenance({ store, db, target: { token: "t", chatId: "42" } });
    expect((await store.get("a"))!.status).toBe("queued");
  });

  it("repeats an idle alert that did not reach the owner", async () => {
    const db = await testDb();
    await addChannel(db, "a");
    await db.query("INSERT INTO channel_activity (channel_id, last_generated_at, idle_after_hours, alerted_at) VALUES ('a','2026-01-01T00:00:00Z',26,NULL)");
    const deps = { store: new ApprovalStore(db), db, target: { token: "t", chatId: "42" } };
    m.sendText.mockRejectedValueOnce(new Error("502"));
    for (let tick = 0; tick < 3; tick++) await runApprovalMaintenance(deps);
    expect(m.sendText).toHaveBeenCalledTimes(2);
  });

  it("does not expire a video decided at the same moment, and survives a non-Error failure", async () => {
    const record = { id: "x", video: video() };
    const store = { stale: async (s: string) => (s === "pending" ? [record] : []), move: async () => false };
    await runApprovalMaintenance({ store, db: { query: async () => { throw "down"; } }, target: {} } as never);
    expect(m.sendText).not.toHaveBeenCalled();
  });
});

describe("startApprovals", () => {
  it("falls back to the bible-only listener without a database", () => {
    m.pool.mockReturnValue(null);
    startApprovals(config);
    expect(m.bible).toHaveBeenCalledWith(config);
  });

  it("serves both kinds of card from one poller and keeps the maintenance running", async () => {
    vi.useFakeTimers();
    m.pool.mockReturnValue({ query: vi.fn().mockResolvedValue({ rows: [] }) });
    const callbackQuery = vi.fn();
    m.bible.mockImplementation((_c, _p, extend) => { extend({ callbackQuery }); return "bot"; });
    expect(startApprovals(config)).toBe("bot");
    expect(callbackQuery).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(m.pool.mock.results[0]!.value.query).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
