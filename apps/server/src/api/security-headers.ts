import type { MiddlewareHandler } from "hono";

const HEADERS: Readonly<Record<string, string>> = {
  // No other site may show this one in a frame. The rest of the content security policy is in the
  // web app's page (svelte.config.js), but a <meta> can't say this. The second is for old browsers.
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  // Browsers ignore this one over http, so development on localhost is not affected.
  "Strict-Transport-Security": "max-age=31536000",
};

/** Tells browsers how to protect the site, on every response: pages, API answers and errors (NFR-4). */
export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(HEADERS)) c.res.headers.set(name, value);
  };
}
