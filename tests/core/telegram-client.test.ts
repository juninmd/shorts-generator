import { describe, it, expect, vi, beforeEach } from "vitest";

const { sendMessage, sendVideo } = vi.hoisted(() => ({ sendMessage: vi.fn(), sendVideo: vi.fn() }));

vi.mock("grammy", () => ({
  InputFile: class { constructor(public path: string) {} },
  Bot: class { api = { sendMessage, sendVideo }; constructor(public token: string) {} },
}));

import { sendTelegramText, sendTelegramVideo } from "../../src/core/telegram-client.js";

describe("telegram client", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends text as HTML unless the caller overrides the parse mode", async () => {
    await sendTelegramText("tok", "chat", "<b>oi</b>");
    expect(sendMessage).toHaveBeenCalledWith("chat", "<b>oi</b>", { parse_mode: "HTML" });
  });

  it("sends video as streamable HTML and keeps caller options such as the keyboard", async () => {
    await sendTelegramVideo("tok", "chat", "/tmp/a.mp4", { caption: "c", reply_markup: { inline_keyboard: [] } });
    const [chat, file, options] = sendVideo.mock.calls[0]!;
    expect(chat).toBe("chat");
    expect(file).toMatchObject({ path: "/tmp/a.mp4" });
    expect(options).toMatchObject({ caption: "c", parse_mode: "HTML", supports_streaming: true, reply_markup: { inline_keyboard: [] } });
  });
});
