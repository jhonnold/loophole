import { expect } from "bun:test";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Problem } from "../api/problem.ts";
import { SESSION_COOKIE } from "../api/session-cookie.ts";

export interface SendOptions {
  /** The session cookie's value. */
  readonly cookie?: string;
  readonly headers?: Record<string, string>;
  /** The client's address. */
  readonly address?: string;
}

/** Sends requests to `app` as the web app does: JSON, same origin, with an optional session. */
export function sender(app: OpenAPIHono) {
  return (method: string, path: string, body?: unknown, options: SendOptions = {}) => {
    const headers: Record<string, string> = { "Sec-Fetch-Site": "same-origin", ...options.headers };
    if (body !== undefined) headers["Content-Type"] ??= "application/json";
    if (options.cookie !== undefined) headers.Cookie = `${SESSION_COOKIE}=${options.cookie}`;
    const env = { requestIP: () => ({ address: options.address ?? "198.51.100.7" }) };
    return app.request(
      path,
      { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
      env,
    );
  };
}

/** The session cookie a response sets: its value and attributes. */
export function setCookie(res: Response): string {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (cookie === undefined) throw new Error("no session cookie set");
  return cookie;
}

/** The value of the session cookie a response sets. */
export function sessionCookie(res: Response): string {
  return setCookie(res)
    .split(";")[0]
    .slice(SESSION_COOKIE.length + 1);
}

export async function expectProblem(
  res: Response,
  status: number,
  title?: string,
): Promise<Problem> {
  expect(res.status).toBe(status);
  expect(res.headers.get("Content-Type")).toStartWith("application/problem+json");
  const body = (await res.json()) as Problem;
  expect(body).toMatchObject({ type: "about:blank", status });
  if (title !== undefined) expect(body.title).toBe(title);
  return body;
}
