import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { AccountManager } from "../managers/account-manager.ts";
import {
  CreateResetLinkRequestSchema,
  ResetLinkSchema,
  SignupListSchema,
} from "./account-schemas.ts";
import { problem, problemResponse } from "./problem.ts";
import { IdParamSchema } from "./schemas.ts";

export interface AdminAccountRouteDeps {
  readonly accounts: AccountManager;
}

const notLoggedIn = problemResponse("Not logged in.");
const notAdmin = problemResponse("Not an admin, or sent from another site (CSRF protection).");
const notWaiting = problemResponse("No sign-up with this id is waiting; it may be answered.");

const listRoute = createRoute({
  method: "get",
  path: "/api/admin/signups",
  summary: "Sign-ups waiting for approval, oldest first (admins only)",
  description: "One that nobody answers is deleted after two weeks.",
  security: [{ session: [] }],
  responses: {
    200: {
      description: "The waiting sign-ups.",
      content: { "application/json": { schema: SignupListSchema } },
    },
    401: notLoggedIn,
    403: problemResponse("Not an admin."),
  },
});

const approveRoute = createRoute({
  method: "post",
  path: "/api/admin/signups/{id}/approve",
  summary: "Let a waiting player in (admins only)",
  description: "They can log in from now on.",
  security: [{ session: [] }],
  request: { params: IdParamSchema },
  responses: {
    204: { description: "Approved." },
    400: problemResponse("Invalid id."),
    401: notLoggedIn,
    403: notAdmin,
    404: notWaiting,
  },
});

const declineRoute = createRoute({
  method: "delete",
  path: "/api/admin/signups/{id}",
  summary: "Decline and delete a waiting sign-up (admins only)",
  security: [{ session: [] }],
  request: { params: IdParamSchema },
  responses: {
    204: { description: "Deleted." },
    400: problemResponse("Invalid id."),
    401: notLoggedIn,
    403: notAdmin,
    404: notWaiting,
  },
});

const resetLinkRoute = createRoute({
  method: "post",
  path: "/api/admin/reset-links",
  summary: "Make a one-time password reset link for a player (admins only)",
  description:
    "The admin passes it on. It works once, for a day, and replaces the player's earlier link. Their password and sessions stay as they are until it is used.",
  security: [{ session: [] }],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateResetLinkRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "The link. It is shown only here.",
      content: { "application/json": { schema: ResetLinkSchema } },
    },
    400: problemResponse("Invalid request body."),
    401: notLoggedIn,
    403: notAdmin,
    404: problemResponse("No approved account has this username."),
    415: problemResponse("Request body is not JSON."),
  },
});

/** Answering sign-ups and making password reset links (PRD FR-19, FR-20). */
export function registerAdminAccountRoutes(app: OpenAPIHono, deps: AdminAccountRouteDeps): void {
  const { accounts } = deps;

  app.openapi(listRoute, (c) => {
    const items = accounts.listRequests().map((u) => ({
      id: u.id,
      username: u.username,
      createdAt: new Date(u.createdAt).toISOString(),
    }));
    return c.json({ items }, 200);
  });

  const answered = (c: Context) =>
    problem(c, 404, "Sign-up not found", { detail: "This sign-up is no longer waiting." });

  app.openapi(approveRoute, (c) =>
    accounts.approve(c.req.valid("param").id) ? c.body(null, 204) : answered(c),
  );

  app.openapi(declineRoute, (c) =>
    accounts.decline(c.req.valid("param").id) ? c.body(null, 204) : answered(c),
  );

  app.openapi(resetLinkRoute, async (c) => {
    const link = await accounts.createResetLink(c.req.valid("json").username);
    if (link === null) {
      return problem(c, 404, "Account not found", {
        detail: "No approved account has this username.",
      });
    }
    c.header("Cache-Control", "no-store");
    return c.json({ ...link, expiresAt: new Date(link.expiresAt).toISOString() }, 201);
  });
}
