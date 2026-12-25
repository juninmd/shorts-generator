import type { MiddlewareHandler } from "hono";

/**
 * Headers for the public OAuth callback pages. They are reached by a browser
 * redirect that carries the consent `code` in the URL and render names that
 * come from the Google account, so: no script may run (CSP), the body is never
 * sniffed into another type, the URL never leaks through Referer, and the page
 * is not cached.
 */
export const OAUTH_PAGE_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/** Applies OAUTH_PAGE_HEADERS to every response of the route, errors included. */
export const oauthPageHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(OAUTH_PAGE_HEADERS)) {
    c.res.headers.set(name, value);
  }
};
