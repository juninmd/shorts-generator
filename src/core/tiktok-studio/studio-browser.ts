import puppeteer, { type CookieData, type LaunchOptions, type Page } from "puppeteer-core";

/** Not needed to upload and publish. Stylesheets stay: without them the buttons may not be clickable. */
const BLOCKED_RESOURCES = new Set(["image", "font", "media", "texttrack", "object", "beacon", "csp_report", "imageset"]);

export function shouldBlockRequest(resourceType: string): boolean {
  return BLOCKED_RESOURCES.has(resourceType);
}

/** Visible on purpose: TikTok Studio does not work reliably without a window. */
export function launchOptions(executablePath = process.env.TIKTOK_CHROME_PATH): LaunchOptions {
  return {
    headless: false,
    ...(executablePath ? { executablePath } : { channel: "chrome" as const }),
    args: [
      "--no-default-browser-check",
      "--no-first-run",
      "--disable-extensions",
      "--disable-default-apps",
      "--disable-component-extensions-with-background-pages",
      "--disable-background-networking",
      "--disable-sync",
      "--mute-audio",
    ],
  };
}

async function preparePage(page: Page): Promise<void> {
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const handled = shouldBlockRequest(request.resourceType()) ? request.abort() : request.continue();
    // A request cancelled by a navigation can no longer be answered; that must not end the batch.
    handled.catch(() => undefined);
  });
  // Leaving an unfinished upload asks "leave site?", which would hang the next video.
  page.on("dialog", (dialog) => {
    (dialog.type() === "beforeunload" ? dialog.accept() : dialog.dismiss()).catch(() => undefined);
  });
}

/** Opens Chrome with the saved session, hands the page over and always closes the browser. */
export async function withStudioPage<T>(cookies: CookieData[], use: (page: Page) => Promise<T>): Promise<T> {
  const browser = await puppeteer.launch(launchOptions());
  try {
    const page = (await browser.pages())[0] ?? await browser.newPage();
    await preparePage(page);
    await browser.setCookie(...cookies);
    return await use(page);
  } finally {
    await browser.close();
  }
}
