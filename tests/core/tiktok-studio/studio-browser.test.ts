import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import puppeteer from "puppeteer-core";
import { launchOptions, shouldBlockRequest, withStudioPage } from "../../../src/core/tiktok-studio/studio-browser.js";

vi.mock("puppeteer-core", () => ({ default: { launch: vi.fn() } }));

function fakeBrowser(openPages: number) {
  const handlers: Record<string, (event: any) => void> = {};
  const page = { setRequestInterception: vi.fn(), on: vi.fn((name: string, handler: any) => { handlers[name] = handler; }) };
  const browser = {
    pages: vi.fn().mockResolvedValue(openPages ? [page] : []),
    newPage: vi.fn().mockResolvedValue(page),
    setCookie: vi.fn(),
    close: vi.fn(),
  };
  vi.mocked(puppeteer.launch).mockResolvedValue(browser as any);
  return { browser, page, handlers };
}

describe("studio browser", () => {
  beforeEach(() => { vi.stubEnv("TIKTOK_CHROME_PATH", ""); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("blocks what the upload does not need and keeps what the buttons depend on", () => {
    for (const type of ["image", "font", "media", "texttrack", "object", "beacon", "csp_report", "imageset"]) expect(shouldBlockRequest(type)).toBe(true);
    for (const type of ["script", "document", "xhr", "stylesheet"]) expect(shouldBlockRequest(type)).toBe(false);
  });

  it("opens a visible window with the installed Chrome or the chosen binary", () => {
    expect(launchOptions()).toMatchObject({ headless: false, channel: "chrome" });
    const custom = launchOptions("/opt/chromium");
    expect(custom).toMatchObject({ headless: false, executablePath: "/opt/chromium" });
    expect(custom).not.toHaveProperty("channel");
  });

  it("reuses the open tab, loads the session first and closes the browser", async () => {
    const { browser, page } = fakeBrowser(1);
    const result = await withStudioPage([{ name: "sid", value: "x", domain: "d" }], async (received) => {
      expect(received).toBe(page);
      expect(browser.setCookie).toHaveBeenCalledWith({ name: "sid", value: "x", domain: "d" });
      return 7;
    });
    expect(result).toBe(7);
    expect(browser.newPage).not.toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalled();
  });

  it("closes the browser when the work fails", async () => {
    const { browser } = fakeBrowser(0);
    await expect(withStudioPage([], async () => { throw new Error("x"); })).rejects.toThrow("x");
    expect(browser.newPage).toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalled();
  });

  it("answers every request and never lets a leave-page dialog hang the next video", async () => {
    const { handlers } = fakeBrowser(1);
    await withStudioPage([], async () => undefined);
    const request = (type: string) => ({ resourceType: () => type, abort: vi.fn().mockRejectedValue(new Error("gone")), continue: vi.fn().mockResolvedValue(undefined) });
    const image = request("image");
    const script = request("script");
    handlers.request!(image);
    handlers.request!(script);
    expect([image.abort, script.continue].map((fn) => fn.mock.calls.length)).toEqual([1, 1]);
    expect(image.continue).not.toHaveBeenCalled();
    const dialog = (type: string) => ({ type: () => type, accept: vi.fn().mockResolvedValue(undefined), dismiss: vi.fn().mockRejectedValue(new Error("gone")) });
    const leave = dialog("beforeunload");
    const alert = dialog("alert");
    handlers.dialog!(leave);
    handlers.dialog!(alert);
    expect(leave.accept).toHaveBeenCalled();
    expect(alert.dismiss).toHaveBeenCalled();
  });
});
