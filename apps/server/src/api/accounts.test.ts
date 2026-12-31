import { describe, expect, test } from "bun:test";
import { setupAccounts } from "../test-support/account-app.ts";
import { expectProblem, sessionCookie, setCookie } from "../test-support/http.ts";

describe("sign-up, login and logout", () => {
  test("the whole path, with the cookie's security attributes", async () => {
    const { users, send, signUp } = setupAccounts();
    const created = await signUp("Ann");
    expect(created.status).toBe(204);
    expect(created.headers.getSetCookie()).toEqual([]); // sign-up doesn't log in

    const credentials = { username: "ann", password: "hunter22" };
    const waiting = await send("POST", "/api/auth/login", credentials);
    expect(waiting.headers.getSetCookie()).toEqual([]);
    expect((await expectProblem(waiting, 403, "Waiting for approval")).detail).toContain(
      "hasn't approved your account",
    );

    users.approve("u-1", 1);
    const login = await send("POST", "/api/auth/login", credentials);
    expect(login.status).toBe(200);
    expect(await login.json()).toEqual({
      id: "u-1",
      username: "Ann",
      isAdmin: false,
      createdAt: "2026-10-25T12:00:00.000Z",
    });
    const cookie = setCookie(login);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Domain=");
    expect(cookie).toStartWith("__Host-loophole_session=");
    expect(cookie).toContain("Expires=Tue, 24 Nov 2026 12:00:00 GMT"); // 30 days
    const token = sessionCookie(login);

    const session = await send("GET", "/api/session", undefined, { cookie: token });
    expect(await session.json()).toMatchObject({ user: { username: "Ann" } });

    const logout = await send("POST", "/api/auth/logout", undefined, { cookie: token });
    expect(logout.status).toBe(204);
    expect(setCookie(logout)).toContain("Max-Age=0");
    const after = await send("GET", "/api/session", undefined, { cookie: token });
    expect(await after.json()).toEqual({ user: null });
  });

  test("GET /api/auth/config says which features the site has", async () => {
    const res = await setupAccounts().send("GET", "/api/auth/config");
    expect(await res.json()).toEqual({ photoImport: null });
  });

  test("an unknown session cookie means logged out and is cleared", async () => {
    const res = await setupAccounts().send("GET", "/api/session", undefined, { cookie: "stale" });
    expect(await res.json()).toEqual({ user: null });
    expect(setCookie(res)).toContain("Max-Age=0");
  });

  test("a taken name is a 409, a reserved one a 400 and a full waiting list a 503", async () => {
    const { signUp, addAccount } = setupAccounts();
    addAccount("Ann");
    await expectProblem(await signUp("ann"), 409, "Username taken");
    await expectProblem(await signUp("admin"), 400, "Username not allowed");
    for (let i = 0; i < 50; i++) {
      expect((await signUp(`player${i}`, { address: `203.0.113.${i}` })).status).toBe(204);
    }
    await expectProblem(await signUp("late"), 503, "Waiting list full");
  });

  test("a filled-in hidden field gets the usual answer and stores nothing", async () => {
    const { users, send } = setupAccounts();
    const body = { username: "ann", password: "hunter22" };
    const bot = await send("POST", "/api/auth/signup", { ...body, topic: "cheap pills" });
    expect(bot.status).toBe(204);
    expect(users.countRequests()).toBe(0);
    // The form sends the field empty.
    const person = await send("POST", "/api/auth/signup", { ...body, topic: "" });
    expect(person.status).toBe(204);
    expect(users.countRequests()).toBe(1);
  });

  test("sign-up validates the body", async () => {
    const { users, send } = setupAccounts();
    const body = { username: "ann", password: "hunter22" };
    const cases = [
      // ASCII only: "émile" next to "Émile", or a Cyrillic "о" in "kuroneko", would pass for another.
      ...["ab", "x".repeat(21), "has space", "a@b.c", 42, "Émile", "kurоneko", "..."].map(
        (username) => ({ ...body, username }),
      ),
      { ...body, password: "short" },
      { ...body, password: "x".repeat(129) },
      { username: "ann" },
      { ...body, isAdmin: true },
    ];
    for (const [i, bad] of cases.entries()) {
      // An address each, since refused attempts count towards the hourly limit.
      const res = await send("POST", "/api/auth/signup", bad, { address: `203.0.113.${i}` });
      await expectProblem(res, 400, "Invalid request");
    }
    expect(users.countRequests()).toBe(0);
  });

  test("a wrong password and an unknown, waiting or declined name get the same 401", async () => {
    const { users, send, signUp, addAccount } = setupAccounts();
    addAccount("ann");
    await signUp("bob");
    await signUp("cat");
    users.deleteRequest("u-3");
    const answers = [];
    for (const [username, password] of [
      ["ann", "nope-nope"],
      ["bob", "nope-nope"],
      ["cat", "hunter22"],
      ["nobody", "hunter22"],
    ]) {
      const res = await send("POST", "/api/auth/login", { username, password });
      answers.push(await expectProblem(res, 401, "Wrong username or password"));
    }
    for (const answer of answers) expect(answer).toEqual(answers[0]);
  });

  test("logging in with a session cookie replaces that session", async () => {
    const { send, logIn, addAccount } = setupAccounts();
    addAccount("ann");
    const first = await logIn();
    const second = await logIn("ann", "hunter22", first);
    expect(second).not.toBe(first);
    const old = await send("GET", "/api/session", undefined, { cookie: first });
    expect(await old.json()).toEqual({ user: null });
  });

  test("deleting the account needs a session and the password", async () => {
    const { users, send, logIn, addAccount } = setupAccounts();
    addAccount("ann");
    const token = await logIn();
    await expectProblem(
      await send("DELETE", "/api/account", { password: "hunter22" }),
      401,
      "Not logged in",
    );
    await expectProblem(
      await send("DELETE", "/api/account", { password: "nope-nope" }, { cookie: token }),
      401,
      "Wrong username or password",
    );
    const res = await send("DELETE", "/api/account", { password: "hunter22" }, { cookie: token });
    expect(res.status).toBe(204);
    expect(setCookie(res)).toContain("Max-Age=0");
    expect(users.getByUsername("ann")).toBeNull();
  });
});

describe("CSRF protection", () => {
  const login = { username: "ann", password: "hunter22" };

  test("refuses state-changing requests from other sites", async () => {
    const { send } = setupAccounts();
    for (const headers of [{ "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }]) {
      await expectProblem(
        await send("POST", "/api/auth/login", login, { headers }),
        403,
        "Cross-site request refused",
      );
    }
    await expectProblem(
      await send(
        "POST",
        "/api/jobs/generate",
        { width: 5, height: 5 },
        {
          headers: { "Sec-Fetch-Site": "cross-site" },
        },
      ),
      403,
    );
  });

  test("without Sec-Fetch-Site, the Origin must match the request's host", async () => {
    const { app } = setupAccounts();
    const post = (headers: Record<string, string>) =>
      app.request("http://loophole.test/api/auth/logout", { method: "POST", headers });
    await expectProblem(await post({ Origin: "http://evil.test" }), 403);
    await expectProblem(await post({ Origin: "null" }), 403);
    expect((await post({ Origin: "http://loophole.test" })).status).toBe(204);
    expect((await post({})).status).toBe(204); // not a browser: no cookies to abuse
  });

  test("reads are never refused", async () => {
    const res = await setupAccounts().send("GET", "/api/session", undefined, {
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    expect(res.status).toBe(200);
  });
});

describe("rate limits", () => {
  test("3 sign-ups a day per address wait for an admin, with Retry-After", async () => {
    const { signUp } = setupAccounts();
    for (let i = 0; i < 3; i++) expect((await signUp(`player${i}`)).status).toBe(204);
    const limited = await signUp("another");
    await expectProblem(limited, 429, "Too many requests");
    expect(limited.headers.get("Retry-After")).toBe("86400");
    expect((await signUp("another", { address: "198.51.100.8" })).status).toBe(204);
  });

  test("sign-up attempts are limited per address, refused ones too", async () => {
    const { signUp } = setupAccounts();
    for (let i = 0; i < 10; i++) expect((await signUp("admin")).status).toBe(400);
    const limited = await signUp("admin");
    await expectProblem(limited, 429, "Too many requests");
    expect(limited.headers.get("Retry-After")).toBe("3600");
    expect((await signUp("admin", { address: "198.51.100.8" })).status).toBe(400);
  });

  test("wrong passwords from one address don't lock the player out at another", async () => {
    const { send, addAccount } = setupAccounts();
    addAccount("ann");
    const logIn = (password: string, address: string) =>
      send("POST", "/api/auth/login", { username: "ann", password }, { address });
    for (let i = 0; i < 10; i++) {
      expect((await logIn("nope-nope", "203.0.113.1")).status).toBe(401);
    }
    const limited = await logIn("hunter22", "203.0.113.1");
    await expectProblem(limited, 429);
    expect(limited.headers.get("Retry-After")).toBe("900");
    expect((await logIn("hunter22", "203.0.113.2")).status).toBe(200);
  });

  test("a made-up username doesn't use up another player's or address's logins", async () => {
    const { send, addAccount } = setupAccounts();
    addAccount("ann");
    const logIn = (username: string, password: string, address: string) =>
      send("POST", "/api/auth/login", { username, password }, { address });
    for (const name of ["ann:203.0.113.5", "203.0.113.5", "203.0.113.5:ann"]) {
      for (const address of ["198.51.100.1", "198.51.100.2", "198.51.100.3"]) {
        for (let i = 0; i < 6; i++) await logIn(name, "nope-nope", address);
      }
    }
    expect((await logIn("ann", "hunter22", "203.0.113.5")).status).toBe(200);
  });

  /** A sign-up that is refused, so only the limit on attempts counts it. */
  const attempt = (send: ReturnType<typeof setupAccounts>["send"], forwarded: string) =>
    send(
      "POST",
      "/api/auth/signup",
      { username: "admin", password: "hunter22" },
      { headers: { "X-Forwarded-For": forwarded } },
    );

  test("without a trusted proxy X-Forwarded-For is ignored, so the socket address is counted", async () => {
    const { send } = setupAccounts({ trustProxy: false });
    for (let i = 0; i < 10; i++) expect((await attempt(send, `10.0.0.${i}`)).status).toBe(400);
    await expectProblem(await attempt(send, "10.0.1.1"), 429);
  });

  test("behind a trusted proxy the last X-Forwarded-For entry is the address", async () => {
    const { send } = setupAccounts({ trustProxy: true });
    for (let i = 0; i < 10; i++) {
      expect((await attempt(send, `10.0.0.${i}, 192.0.2.1`)).status).toBe(400);
    }
    expect((await attempt(send, "10.0.0.1, 192.0.2.1")).status).toBe(429);
    expect((await attempt(send, "192.0.2.1, 192.0.2.2")).status).toBe(400);
  });
});
