import type { MiddlewareHandler } from "hono";
import type { SessionManager } from "../managers/session-manager.ts";
import { problem } from "./problem.ts";
import { currentUser } from "./session-cookie.ts";

/** Middleware that refuses anyone but a logged-in admin. */
export function adminsOnly(sessions: SessionManager): MiddlewareHandler {
  return async (c, next) => {
    const user = await currentUser(c, sessions);
    if (user === null) return problem(c, 401, "Not logged in");
    if (!user.isAdmin) return problem(c, 403, "Admins only");
    return next();
  };
}
