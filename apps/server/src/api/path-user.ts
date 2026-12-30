import type { Context } from "hono";
import type { SessionManager } from "../managers/session-manager.ts";
import type { RateLimiter, RateRule } from "../ports.ts";
import { problem, tooManyRequests } from "./problem.ts";
import { currentUser } from "./session-cookie.ts";

/**
 * The logged-in user when the path names them (`/api/users/{userId}/…`), or the error response to
 * send. Naming the user in the path means a page that still thinks someone else is logged in (after
 * a login in another tab) gets a 403 instead of reading or writing the new account's data. Requests
 * count towards `rule` per user, under `name`.
 */
export async function pathUser(
  c: Context,
  deps: { readonly sessions: SessionManager; readonly limiter: RateLimiter },
  userId: string,
  name: string,
  rule: RateRule,
) {
  const user = await currentUser(c, deps.sessions);
  if (user === null) return { error: problem(c, 401, "Not logged in") };
  if (user.id !== userId) {
    return {
      error: problem(c, 403, "Logged in as someone else", {
        detail: "This belongs to another account. Reload the page.",
      }),
    };
  }
  const decision = deps.limiter.hit(`${name}:${user.id}`, rule);
  if (!decision.allowed) return { error: tooManyRequests(c, decision.retryAfterMs) };
  return { user };
}
