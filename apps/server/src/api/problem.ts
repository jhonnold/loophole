import type { z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ProblemSchema } from "./schemas.ts";

export type Problem = z.infer<typeof ProblemSchema>;

/**
 * An `application/problem+json` response (RFC 9457). Built with `c.json` so route handlers
 * type-check against their declared error responses; the header overrides the content type.
 */
export function problem<S extends ContentfulStatusCode>(
  c: Context,
  status: S,
  title: string,
  extra: Pick<Problem, "detail" | "errors"> = {},
) {
  const body: Problem = { type: "about:blank", title, status, ...extra };
  return c.json(body, status, { "Content-Type": "application/problem+json" });
}

/** A 429 problem with `Retry-After` in whole seconds. */
export function tooManyRequests(c: Context, retryAfterMs: number) {
  c.header("Retry-After", String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
  return problem(c, 429, "Too many requests", {
    detail: "Too many attempts. Wait a little and try again.",
  });
}

/** An error response in a route's OpenAPI definition. */
export const problemResponse = (description: string) => ({
  description,
  content: { "application/problem+json": { schema: ProblemSchema } },
});
