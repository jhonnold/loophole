import { describe, expect, test } from "bun:test";
import { setupAccounts } from "../test-support/account-app.ts";
import { expectProblem } from "../test-support/http.ts";

describe("waiting sign-ups", () => {
  test("an admin sees who is waiting, oldest first, and lets one in", async () => {
    const { clock, send, signUp, logIn, addAccount } = setupAccounts();
    addAccount("boss", { admin: true });
    const admin = await logIn("boss");
    await signUp("ann");
    clock.advance(1000);
    await signUp("bob");
    const list = async () =>
      (await send("GET", "/api/admin/signups", undefined, { cookie: admin })).json();
    expect(await list()).toEqual({
      items: [
        {
          id: "u-2",
          username: "ann",
          createdAt: "2026-10-25T12:00:00.000Z",
        },
        { id: "u-3", username: "bob", createdAt: "2026-10-25T12:00:01.000Z" },
      ],
    });
    const approve = () =>
      send("POST", "/api/admin/signups/u-2/approve", undefined, { cookie: admin });
    expect((await approve()).status).toBe(204);
    await logIn("ann");
    expect(await list()).toMatchObject({ items: [{ username: "bob" }] });
    await expectProblem(await approve(), 404, "Sign-up not found");
  });

  test("declining deletes a sign-up, but never an approved account", async () => {
    const { users, send, signUp, logIn, addAccount } = setupAccounts();
    const boss = addAccount("boss", { admin: true });
    const admin = await logIn("boss");
    await signUp("ann");
    const decline = (id: string) =>
      send("DELETE", `/api/admin/signups/${id}`, undefined, { cookie: admin });
    expect((await decline("u-2")).status).toBe(204);
    expect(users.getByUsername("ann")).toBeNull();
    await expectProblem(await decline("u-2"), 404, "Sign-up not found");
    await expectProblem(await decline(boss.id), 404, "Sign-up not found");
    expect(users.get(boss.id)).not.toBeNull();
  });
});

describe("password reset links", () => {
  test("an admin's link sets a new password once and ends the player's sessions", async () => {
    const { send, logIn, addAccount } = setupAccounts();
    addAccount("boss", { admin: true });
    addAccount("Ann");
    const admin = await logIn("boss");
    const player = await logIn("ann");
    const res = await send(
      "POST",
      "/api/admin/reset-links",
      { username: " ann " },
      { cookie: admin },
    );
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const link = (await res.json()) as { username: string; url: string; expiresAt: string };
    expect(link).toEqual({
      username: "Ann",
      url: "http://web.test/reset-password#token=link-1",
      expiresAt: "2026-10-26T12:00:00.000Z",
    });
    const reset = () =>
      send("POST", "/api/auth/reset-password", {
        token: link.url.split("#token=")[1],
        password: "brand-new-pw",
      });
    expect((await reset()).status).toBe(204);
    const old = await send("GET", "/api/session", undefined, { cookie: player });
    expect(await old.json()).toEqual({ user: null });
    await logIn("ann", "brand-new-pw");
    await expectProblem(await reset(), 400, "Invalid or expired link");
  });

  test("there is no link for an unknown or waiting player", async () => {
    const { send, signUp, logIn, addAccount } = setupAccounts();
    addAccount("boss", { admin: true });
    const admin = await logIn("boss");
    await signUp("ann");
    for (const username of ["ann", "nobody"]) {
      await expectProblem(
        await send("POST", "/api/admin/reset-links", { username }, { cookie: admin }),
        404,
        "Account not found",
      );
    }
  });
});

test("the admin account routes refuse guests (401), players (403) and other sites (403)", async () => {
  const { users, send, signUp, logIn, addAccount } = setupAccounts();
  addAccount("boss", { admin: true });
  addAccount("ann");
  const admin = await logIn("boss");
  const ann = await logIn("ann");
  await signUp("bob");
  const routes = [
    ["GET", "/api/admin/signups", undefined],
    ["POST", "/api/admin/signups/u-3/approve", undefined],
    ["DELETE", "/api/admin/signups/u-3", undefined],
    ["POST", "/api/admin/reset-links", { username: "ann" }],
  ] as const;
  for (const [method, path, body] of routes) {
    await expectProblem(await send(method, path, body), 401, "Not logged in");
    await expectProblem(await send(method, path, body, { cookie: ann }), 403, "Admins only");
    if (method === "GET") continue;
    const crossSite = { cookie: admin, headers: { "Sec-Fetch-Site": "cross-site" } };
    await expectProblem(
      await send(method, path, body, crossSite),
      403,
      "Cross-site request refused",
    );
  }
  expect(users.get("u-3")?.approvedAt).toBeNull();
});
