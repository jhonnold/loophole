import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import type { UserRecord } from "../domain.ts";
import type { AccountManager } from "../managers/account-manager.ts";
import { PHOTO_MAX_CELLS, type PhotoImportManager } from "../managers/photo-import-manager.ts";
import type { SessionManager } from "../managers/session-manager.ts";
import type { ApiMetrics, RateLimiter, RateRule } from "../ports.ts";
import {
  AuthConfigSchema,
  DeleteAccountRequestSchema,
  LogInRequestSchema,
  ResetPasswordRequestSchema,
  SessionSchema,
  SignUpRequestSchema,
  UserSchema,
} from "./account-schemas.ts";
import { clientAddress, rateLimitKey } from "./client-address.ts";
import { problem, problemResponse, tooManyRequests } from "./problem.ts";
import {
  clearSessionCookie,
  currentUser,
  SESSION_COOKIE,
  sessionToken,
  setSessionCookie,
} from "./session-cookie.ts";

export interface AccountRouteDeps {
  readonly accounts: AccountManager;
  readonly sessions: SessionManager;
  readonly limiter: RateLimiter;
  /** Take the client's address from X-Forwarded-For (see `clientAddress`). */
  readonly trustProxy: boolean;
  /** Reading puzzles from photos, when it is set up. */
  readonly photoImport?: PhotoImportManager;
  readonly metrics?: Pick<ApiMetrics, "authFailure">;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Limits per client address (NFR-4). The account manager also limits per account. */
const ADDRESS_LIMITS = {
  signup: { limit: 10, windowMs: HOUR },
  login: { limit: 20, windowMs: 15 * MINUTE },
  resetPassword: { limit: 20, windowMs: 15 * MINUTE },
  deleteAccount: { limit: 10, windowMs: 15 * MINUTE },
} satisfies Record<string, RateRule>;

const json = <T>(schema: T) => ({ content: { "application/json": { schema } }, required: true });

const crossSite = problemResponse("Sent from another site (CSRF protection).");
const tooMany = problemResponse("Too many attempts; `Retry-After` says when to try again.");
const invalid = problemResponse("Invalid request body.");

const configRoute = createRoute({
  method: "get",
  path: "/api/auth/config",
  summary: "Which optional features the site has",
  responses: {
    200: {
      description: "Settings.",
      content: { "application/json": { schema: AuthConfigSchema } },
    },
  },
});

const sessionRoute = createRoute({
  method: "get",
  path: "/api/session",
  summary: "Who is logged in",
  responses: {
    200: {
      description: "The logged-in user, or null.",
      content: { "application/json": { schema: SessionSchema } },
    },
  },
});

const signUpRoute = createRoute({
  method: "post",
  path: "/api/auth/signup",
  summary: "Ask for an account",
  description:
    "The sign-up waits until an admin approves it; until then the player can't log in. One that nobody answers is deleted after two weeks.",
  request: { body: json(SignUpRequestSchema) },
  responses: {
    204: { description: "Waiting for an admin." },
    400: problemResponse("Invalid body, or a username that can't be used."),
    403: crossSite,
    409: problemResponse("The username is taken."),
    429: tooMany,
    503: problemResponse("Too many sign-ups are waiting already."),
  },
});

const logInRoute = createRoute({
  method: "post",
  path: "/api/auth/login",
  summary: "Log in",
  description: "Sets a new session cookie and ends the session of the cookie sent, if any.",
  request: { body: json(LogInRequestSchema) },
  responses: {
    200: {
      description: "Logged in.",
      content: { "application/json": { schema: UserSchema } },
    },
    400: invalid,
    401: problemResponse("Wrong username or password."),
    403: problemResponse(
      "The account still waits for approval, or sent from another site (CSRF protection).",
    ),
    429: tooMany,
  },
});

const logOutRoute = createRoute({
  method: "post",
  path: "/api/auth/logout",
  summary: "Log out",
  responses: { 204: { description: "Logged out (also when no one was)." }, 403: crossSite },
});

const resetRoute = createRoute({
  method: "post",
  path: "/api/auth/reset-password",
  summary: "Set a new password with the token of a reset link",
  description: "Logs the account out everywhere. Does not log in.",
  request: { body: json(ResetPasswordRequestSchema) },
  responses: {
    204: { description: "Password changed." },
    400: problemResponse("Invalid body, or the link is invalid, used or expired."),
    403: crossSite,
    429: tooMany,
  },
});

const deleteAccountRoute = createRoute({
  method: "delete",
  path: "/api/account",
  summary: "Delete the logged-in account and all its data",
  security: [{ session: [] }],
  request: { body: json(DeleteAccountRequestSchema) },
  responses: {
    204: { description: "Deleted and logged out." },
    400: invalid,
    401: problemResponse("Not logged in, or wrong password."),
    403: crossSite,
    429: tooMany,
  },
});

/** Sign-up, login, logout, password reset, account deletion. */
export function registerAccountRoutes(app: OpenAPIHono, deps: AccountRouteDeps): void {
  const { accounts, sessions, limiter, trustProxy } = deps;

  app.openAPIRegistry.registerComponent("securitySchemes", "session", {
    type: "apiKey",
    in: "cookie",
    name: SESSION_COOKIE,
  });

  /** What rate limits count the client by. */
  const address = (c: Context) => rateLimitKey(clientAddress(c, trustProxy));

  /** Middleware that applies the limit `name` to the client's address. */
  const byAddress =
    (name: keyof typeof ADDRESS_LIMITS): MiddlewareHandler =>
    async (c, next) => {
      const decision = limiter.hit(`${name}:${address(c)}`, ADDRESS_LIMITS[name]);
      return decision.allowed ? next() : tooManyRequests(c, decision.retryAfterMs);
    };

  app.use("/api/auth/signup", byAddress("signup"));
  app.use("/api/auth/login", byAddress("login"));
  app.use("/api/auth/reset-password", byAddress("resetPassword"));
  app.on("DELETE", "/api/account", byAddress("deleteAccount"));

  app.openapi(configRoute, (c) =>
    c.json(
      {
        photoImport: deps.photoImport === undefined ? null : { maxCells: PHOTO_MAX_CELLS },
      },
      200,
    ),
  );

  app.openapi(sessionRoute, async (c) => {
    const user = await currentUser(c, sessions);
    return c.json({ user: user === null ? null : toUserDto(user) }, 200);
  });

  app.openapi(signUpRoute, async (c) => {
    const { username, password, topic } = c.req.valid("json");
    // Only a bot fills in the hidden field. It gets the usual answer, so it learns nothing.
    if (topic) deps.metrics?.authFailure("honeypot");
    else await accounts.signUp({ username, password, address: address(c) });
    return c.body(null, 204);
  });

  app.openapi(logInRoute, async (c) => {
    const { username, password } = c.req.valid("json");
    const { user, session } = await accounts.logIn({
      username,
      password,
      address: address(c),
      previousToken: sessionToken(c),
    });
    setSessionCookie(c, session);
    return c.json(toUserDto(user), 200);
  });

  app.openapi(logOutRoute, async (c) => {
    const token = sessionToken(c);
    if (token !== null) await sessions.end(token);
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  app.openapi(resetRoute, async (c) => {
    const { token, password } = c.req.valid("json");
    await accounts.resetPassword(token, password);
    return c.body(null, 204);
  });

  app.openapi(deleteAccountRoute, async (c) => {
    const user = await currentUser(c, sessions);
    if (user === null) return problem(c, 401, "Not logged in");
    await accounts.deleteAccount(user.id, c.req.valid("json").password);
    clearSessionCookie(c);
    return c.body(null, 204);
  });
}

function toUserDto(u: UserRecord) {
  return {
    id: u.id,
    username: u.username,
    isAdmin: u.isAdmin,
    createdAt: new Date(u.createdAt).toISOString(),
  };
}
