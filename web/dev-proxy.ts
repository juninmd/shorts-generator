import type { ClientRequest, IncomingMessage } from "node:http";

/**
 * Browsers leave Origin out of same-origin GETs, and behind the Vite proxy the API
 * looks same-origin, so it refused every read of the panel. Send the address the
 * page was opened on; ADMIN_ALLOWED_ORIGINS still decides whether it is accepted.
 */
export function addMissingOrigin(
  proxyReq: Pick<ClientRequest, "setHeader">,
  req: Pick<IncomingMessage, "headers">,
): void {
  if (!req.headers.origin && req.headers.host) {
    proxyReq.setHeader("origin", `http://${req.headers.host}`);
  }
}
