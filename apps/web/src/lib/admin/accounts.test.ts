import { describe, expect, test } from "bun:test";
import { createApiClient } from "@loophole/api-client";
import { createAdminAccounts } from "./accounts.ts";

/** The client over a fake API that gives each request the next answer, and the requests made. */
function setup(...answers: [status: number, body?: unknown][]) {
  const requests: { route: string; body: unknown }[] = [];
  const fetch = (async (input: Request) => {
    const text = await input.text();
    requests.push({
      route: `${input.method} ${new URL(input.url).pathname}`,
      body: text ? JSON.parse(text) : undefined,
    });
    const answer = answers.shift();
    if (answer === undefined) throw new TypeError("Failed to fetch");
    const [status, body] = answer;
    return new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof globalThis.fetch;
  return {
    accounts: createAdminAccounts(createApiClient({ baseUrl: "http://api.test", fetch })),
    requests,
  };
}

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

describe("admin accounts client", () => {
  test("lists who is waiting, or null when the server refuses or can't be reached", async () => {
    const ann = { id: "u1", username: "ann", createdAt: "2026-10-25T12:00:00.000Z" };
    const { accounts } = setup(
      [200, { items: [ann] }],
      [403, { title: "Admins only", status: 403 }],
    );
    expect(await accounts.waiting()).toEqual([ann]);
    expect(await accounts.waiting()).toBeNull();
    expect(await accounts.waiting()).toBeNull();
  });

  test("approves and declines; only declining one that no longer waits counts as done", async () => {
    const gone = {
      title: "Sign-up not found",
      detail: "This sign-up is no longer waiting.",
      status: 404,
    };
    const { accounts, requests } = setup(
      [204],
      [204],
      [404, gone],
      [404, gone],
      [500, { title: "Internal server error", status: 500 }],
    );
    expect(await accounts.approve("u1")).toEqual({ ok: true });
    expect(await accounts.decline("u2")).toEqual({ ok: true });
    expect(await accounts.decline("u2")).toEqual({ ok: true });
    expect(await accounts.approve("u2")).toEqual({ ok: false, message: gone.detail });
    expect(await accounts.approve("u3")).toEqual({ ok: false, message: "Internal server error" });
    expect(await accounts.approve("u3")).toEqual({ ok: false, message: OFFLINE });
    expect(requests.slice(0, 2).map((r) => r.route)).toEqual([
      "POST /api/admin/signups/u1/approve",
      "DELETE /api/admin/signups/u2",
    ]);
  });

  test("makes a reset link, or says why not", async () => {
    const link = {
      username: "Ann",
      url: "http://web.test/reset-password#token=t",
      expiresAt: "2026-10-26T12:00:00.000Z",
    };
    const { accounts, requests } = setup(
      [201, link],
      [
        404,
        {
          title: "Account not found",
          detail: "No approved account has this username.",
          status: 404,
        },
      ],
    );
    expect(await accounts.resetLink("ann")).toEqual({ ok: true, link });
    expect(requests).toEqual([{ route: "POST /api/admin/reset-links", body: { username: "ann" } }]);
    expect(await accounts.resetLink("nobody")).toEqual({
      ok: false,
      message: "No approved account has this username.",
    });
    expect(await accounts.resetLink("ann")).toEqual({ ok: false, message: OFFLINE });
  });
});
