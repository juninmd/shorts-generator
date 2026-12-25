const PUBLISHED = /publicad[oa]|published|\bposted\b|has been uploaded|foi enviado|em análise|under review/i;
const REJECTED = /não foi possível|tente novamente|falhou|couldn.t|failed|try again|something went wrong/i;

export type Verdict = { done: true } | { done: false; message: string } | null;

interface PageDocument {
  querySelectorAll(selector: string): ArrayLike<{ innerText: string }>;
}

/** Runs inside the page. Reads notices and dialogs only: the fixed page text also says "enviado". */
export function readNotices(): string {
  const { document } = globalThis as unknown as { document: PageDocument };
  const nodes = document.querySelectorAll(
    '[role="dialog"], [role="alert"], [role="status"], [class*="toast" i], [class*="modal" i]',
  );
  return Array.from(nodes, (node) => node.innerText).join("\n").trim();
}

/** What the page says about the publish click; null while it says nothing. */
export function judge(uploadUrl: string, currentUrl: string, notices: string): Verdict {
  const from = new URL(uploadUrl);
  const now = new URL(currentUrl);
  // After publishing, the Studio moves to the content list.
  if (now.origin === from.origin && /\/content\/?$/.test(now.pathname)) return { done: true };
  if (REJECTED.test(notices)) return { done: false, message: notices.replace(/\s+/g, " ").slice(0, 200) };
  return PUBLISHED.test(notices) ? { done: true } : null;
}

/** Only what showed up after the click: the "video uploaded" notice does not confirm the publish. */
export function newNotices(before: string, now: string): string {
  const old = new Set(before.split("\n"));
  return now.split("\n").filter((line) => !old.has(line)).join("\n");
}
