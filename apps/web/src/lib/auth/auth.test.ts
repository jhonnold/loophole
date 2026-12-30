import { describe, expect, test } from "bun:test";
import { createApiClient } from "@loophole/api-client";
import { get } from "svelte/store";
import { createAuth, failureMessage, tokenFromHash, type User } from "./auth.ts";

const USER: User = {
  id: "u1",
  username: "ann",
  isAdmin: false,
  createdAt: "2026-10-25T12:00:00.000Z",
};

type Reply = [status: number, body?: unknown];

/**
 * An auth store over a fake API: `routes` maps "METHOD /path" to a reply (or a function giving
 * one). Records each request as "METHOD /path" with its JSON body.
 */
function setup(routes: Record<string, Reply | (() => Reply)>) {
  const requests: { route: string; body: unknown }[] = [];
  const fetch = (async (input: Request) => {
    const route = `${input.method} ${new URL(input.url).pathname}`;
    const text = await input.text();
    requests.push({ route, body: text ? JSON.parse(text) : undefined });
    const entry = routes[route];
    const [status, body] =
      typeof entry === "function" ? entry() : (entry ?? [404, { title: "Not found" }]);
    if (status === 204) return new Response(null, { status });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
    });
  }) as typeof globalThis.fetch;
  const auth = createAuth(createApiClient({ baseUrl: "http://api.test", fetch }));
  return { auth, requests };
}

describe("auth store", () => {
  test("starts loading; refresh sets the user or guest", async () => {
    let user: User | null = USER;
    const { auth } = setup({ "GET /api/session": () => [200, { user }] });
    expect(get(auth)).toEqual({ status: "loading" });
    await auth.refresh();
    expect(get(auth)).toEqual({ status: "user", user: USER });
    user = null;
    await auth.refresh();
    expect(get(auth)).toEqual({ status: "guest" });
  });

  test("a missing or unreachable API means guest", async () => {
    const { auth } = setup({ "GET /api/session": [500, { title: "Internal server error" }] });
    await auth.refresh();
    expect(get(auth)).toEqual({ status: "guest" });
    const offline = createAuth(
      createApiClient({
        baseUrl: "http://api.test",
        fetch: (async () => {
          throw new TypeError("Failed to fetch");
        }) as unknown as typeof globalThis.fetch,
      }),
    );
    await offline.refresh();
    expect(get(offline)).toEqual({ status: "guest" });
    expect(await offline.logIn("ann", "pw")).toEqual({
      ok: false,
      message: "Couldn't reach the server. Check your connection and try again.",
    });
  });

  test("logIn sends the credentials and stores the user", async () => {
    const { auth, requests } = setup({ "POST /api/auth/login": [200, USER] });
    expect(await auth.logIn("ann", "hunter22")).toEqual({ ok: true });
    expect(requests).toEqual([
      { route: "POST /api/auth/login", body: { username: "ann", password: "hunter22" } },
    ]);
    expect(get(auth)).toEqual({ status: "user", user: USER });
  });

  test("a failed login reports the server's message and changes nothing", async () => {
    const { auth } = setup({
      "POST /api/auth/login": [
        401,
        {
          type: "about:blank",
          title: "Wrong username or password",
          status: 401,
          detail: "The username or password is wrong.",
        },
      ],
    });
    expect(await auth.logIn("ann", "nope")).toEqual({
      ok: false,
      message: "The username or password is wrong.",
    });
    expect(get(auth)).toEqual({ status: "loading" });
  });

  test("a password reset shows who is still logged in", async () => {
    let user: User | null = USER;
    const { auth } = setup({
      "GET /api/session": () => [200, { user }],
      "POST /api/auth/reset-password": [204],
    });
    await auth.resetPassword("another-account's", "new-password");
    expect(get(auth)).toEqual({ status: "user", user: USER });
    user = null;
    await auth.resetPassword("their-own", "new-password");
    expect(get(auth)).toEqual({ status: "guest" });
  });

  test("logOut and account deletion leave a guest", async () => {
    const { auth, requests } = setup({
      "POST /api/auth/login": [200, USER],
      "POST /api/auth/logout": [204],
      "DELETE /api/account": [204],
    });
    await auth.logIn("ann", "hunter22");
    await auth.logOut();
    expect(get(auth)).toEqual({ status: "guest" });
    await auth.logIn("ann", "hunter22");
    expect(await auth.deleteAccount("hunter22")).toEqual({ ok: true });
    expect(get(auth)).toEqual({ status: "guest" });
    expect(requests.at(-1)).toEqual({
      route: "DELETE /api/account",
      body: { password: "hunter22" },
    });
  });

  test("a failed logOut stays logged in and reports the failure", async () => {
    const { auth } = setup({
      "POST /api/auth/login": [200, USER],
      "POST /api/auth/logout": [403, { title: "Forbidden" }],
    });
    await auth.logIn("ann", "hunter22");
    const result = await auth.logOut();
    expect(result.ok).toBe(false);
    expect(get(auth)).toEqual({ status: "user", user: USER });
  });

  test("sign-up passes its fields through, logs nobody in and has its own limit message", async () => {
    let status = 204;
    const { auth, requests } = setup({ "POST /api/auth/signup": () => [status, {}] });
    const request = { username: "ann", password: "hunter22", topic: "" };
    expect(await auth.signUp(request)).toEqual({ ok: true });
    expect(requests.map((r) => r.body)).toEqual([request]);
    expect(get(auth)).toEqual({ status: "loading" });
    status = 429;
    expect(await auth.signUp(request)).toEqual({
      ok: false,
      message: "Too many sign-ups from your connection. Try again later.",
    });
  });
});

describe("helpers", () => {
  test("failureMessage", () => {
    expect(failureMessage(429, { title: "Too many requests" })).toBe(
      "Too many attempts. Wait a few minutes and try again.",
    );
    expect(failureMessage(400, { title: "Invalid request", detail: "password: Too small" })).toBe(
      "Check the form and try again.",
    );
    expect(
      failureMessage(409, {
        title: "Username taken",
        detail: "That username is taken. Choose another one.",
      }),
    ).toBe("That username is taken. Choose another one.");
    expect(failureMessage(403, { title: "Cross-site request refused" })).toBe(
      "Cross-site request refused",
    );
    expect(failureMessage(502, undefined)).toBe("Something went wrong (HTTP 502).");
  });

  test("tokenFromHash", () => {
    expect(tokenFromHash("#token=abc_-1")).toBe("abc_-1");
    expect(tokenFromHash("token=abc")).toBe("abc");
    expect(tokenFromHash("")).toBeNull();
    expect(tokenFromHash("#token=")).toBeNull();
    expect(tokenFromHash("#other=1")).toBeNull();
  });
});
