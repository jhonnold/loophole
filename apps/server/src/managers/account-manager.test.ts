import { describe, expect, test } from "bun:test";
import { MemoryRateLimiter } from "../adapters/rate-limiter.ts";
import {
  FakeClock,
  FakeResetTokenRepository,
  FakeSessionRepository,
  FakeUserRepository,
  fakePasswordHasher,
  sequentialIds,
  testUser,
} from "../test-support/fakes.ts";
import {
  AccountManager,
  MAX_WAITING,
  REQUEST_TTL_MS,
  REQUESTS_PER_ADDRESS,
  RESET_TOKEN_TTL_MS,
} from "./account-manager.ts";
import {
  AwaitingApprovalError,
  InvalidCredentialsError,
  InvalidTokenError,
  RateLimitedError,
  UsernameNotAllowedError,
  UsernameTakenError,
  WaitingListFullError,
} from "./errors.ts";
import { SessionManager } from "./session-manager.ts";

function setup(passwords = fakePasswordHasher) {
  const clock = new FakeClock(1_000_000);
  const users = new FakeUserRepository();
  const sessions = new SessionManager({
    sessions: new FakeSessionRepository(),
    users,
    clock,
    newToken: sequentialIds("session"),
    ttlMs: 60_000,
  });
  const accounts = new AccountManager({
    users,
    tokens: new FakeResetTokenRepository(),
    sessions,
    passwords,
    limiter: new MemoryRateLimiter(clock),
    clock,
    newId: sequentialIds("u"),
    newToken: sequentialIds("link"),
    publicUrl: "http://web.test",
  });
  const signUp = (username = "Ann", address = "203.0.113.5") =>
    accounts.signUp({ username, password: "hunter22", address });
  const logIn = (
    username = "Ann",
    password = "hunter22",
    options: { address?: string; previousToken?: string } = {},
  ) =>
    accounts.logIn({
      username,
      password,
      address: options.address ?? "203.0.113.5",
      previousToken: options.previousToken ?? null,
    });
  /** Adds the approved account "Ann" with the id "ann". */
  const addAnn = () => users.insert(testUser("ann", { username: "Ann" }));
  return { clock, users, sessions, accounts, signUp, logIn, addAnn };
}

/** The token in a reset link made for `username`. */
async function linkToken(accounts: AccountManager, username = "Ann"): Promise<string> {
  const link = await accounts.createResetLink(username);
  if (link === null) throw new Error("no link");
  return link.url.split("#token=")[1];
}

describe("AccountManager sign-up", () => {
  test("stores a waiting user with a hashed password", async () => {
    const { users, accounts, signUp } = setup();
    await signUp();
    expect(accounts.listRequests()).toEqual([
      {
        id: "u-1",
        username: "Ann",
        passwordHash: "hashed:hunter22",
        approvedAt: null,
        isAdmin: false,
        createdAt: 1_000_000,
      },
    ]);
    expect(users.users.size).toBe(1);
  });

  test("refuses a name a player or a waiting sign-up has, ignoring case, and keeps theirs", async () => {
    const { users, signUp, addAnn } = setup();
    addAnn();
    await expect(signUp("ANN")).rejects.toBeInstanceOf(UsernameTakenError);
    await signUp("bob");
    await expect(signUp("Bob")).rejects.toBeInstanceOf(UsernameTakenError);
    expect([...users.users.values()].map((u) => u.username)).toEqual(["Ann", "bob"]);
  });

  test("refuses names that would pass for staff or mislead on a leaderboard", async () => {
    const { users, signUp } = setup();
    for (const name of ["You", "Anonymous", "Admin", "the-admin", "Loophole", "official.one"]) {
      await expect(signUp(name)).rejects.toBeInstanceOf(UsernameNotAllowedError);
    }
    expect(users.users.size).toBe(0);
  });

  test("puts 3 sign-ups a day per address on the list; refused ones don't count", async () => {
    const { clock, signUp } = setup();
    for (let i = 0; i < REQUESTS_PER_ADDRESS.limit; i++) {
      await signUp(`player${i}`);
      await expect(signUp("admin")).rejects.toBeInstanceOf(UsernameNotAllowedError);
    }
    const limited = signUp("another");
    await expect(limited).rejects.toBeInstanceOf(RateLimitedError);
    await expect(limited).rejects.toMatchObject({ retryAfterMs: 24 * 60 * 60_000 });
    await signUp("another", "203.0.113.6");
    clock.advance(24 * 60 * 60_000);
    await signUp("one-more");
  });

  test("a full waiting list refuses sign-ups until one is answered", async () => {
    const { accounts, signUp } = setup();
    for (let i = 0; i < MAX_WAITING; i++) await signUp(`player${i}`, `203.0.113.${i}`);
    await expect(signUp("late", "203.0.113.99")).rejects.toBeInstanceOf(WaitingListFullError);
    accounts.approve("u-1");
    await signUp("late", "203.0.113.99");
  });

  test("sign-ups that come in at once can't overfill the list or share a name", async () => {
    const { users, signUp } = setup();
    for (let i = 1; i < MAX_WAITING; i++) await signUp(`player${i}`, `203.0.113.${i}`);
    const both = await Promise.allSettled([signUp("one", "192.0.2.1"), signUp("two", "192.0.2.2")]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(users.countRequests()).toBe(MAX_WAITING);
  });

  test("a sign-up nobody answers is deleted after two weeks, and its name is free", async () => {
    const { clock, accounts, signUp, addAnn } = setup();
    addAnn();
    await signUp("bob");
    clock.advance(REQUEST_TTL_MS - 1);
    expect(accounts.listRequests()).toHaveLength(1);
    clock.advance(1);
    await signUp("bob");
    expect(accounts.listRequests().map((u) => u.id)).toEqual(["u-2"]);
    clock.advance(REQUEST_TTL_MS);
    expect(accounts.listRequests()).toEqual([]);
    expect(await accounts.createResetLink("Ann")).not.toBeNull(); // approved accounts stay
  });
});

describe("AccountManager approval", () => {
  test("approve lets the player in, once", async () => {
    const { clock, users, accounts, signUp, logIn } = setup();
    await signUp();
    await expect(logIn()).rejects.toBeInstanceOf(AwaitingApprovalError);
    clock.advance(5);
    expect(accounts.approve("u-1")).toBe(true);
    expect(users.get("u-1")?.approvedAt).toBe(1_000_005);
    expect((await logIn()).user.id).toBe("u-1");
    expect(accounts.approve("u-1")).toBe(false);
    expect(accounts.approve("nobody")).toBe(false);
    expect(accounts.listRequests()).toEqual([]);
  });

  test("decline deletes a waiting sign-up, never an approved account", async () => {
    const { users, accounts, signUp, logIn, addAnn } = setup();
    addAnn();
    await signUp("bob");
    expect(accounts.decline("u-1")).toBe(true);
    expect(accounts.decline("u-1")).toBe(false);
    await expect(logIn("bob")).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(accounts.decline("ann")).toBe(false);
    expect(users.get("ann")).not.toBeNull();
  });
});

describe("AccountManager login", () => {
  test("checks the password, ignores the name's case and starts a session", async () => {
    const { sessions, logIn, addAnn } = setup();
    addAnn();
    const { user, session } = await logIn("aNN");
    expect(user.id).toBe("ann");
    expect(session.token).toBe("session-1");
    expect((await sessions.authenticate("session-1"))?.id).toBe("ann");
  });

  test("a wrong password fails the same for a player, a waiting one and nobody", async () => {
    const { signUp, logIn, addAnn } = setup();
    addAnn();
    await signUp("bob");
    for (const name of ["Ann", "bob", "nobody"]) {
      await expect(logIn(name, "nope")).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
  });

  test("logging in again replaces the session sent with the request", async () => {
    const { sessions, logIn, addAnn } = setup();
    addAnn();
    await logIn();
    await logIn("Ann", "hunter22", { previousToken: "session-1" });
    expect(await sessions.authenticate("session-1")).toBeNull();
    expect(await sessions.authenticate("session-2")).not.toBeNull();
  });

  test("10 attempts in 15 minutes lock an account for that address only", async () => {
    const { clock, logIn, addAnn } = setup();
    addAnn();
    for (let i = 0; i < 10; i++) {
      await expect(logIn(i % 2 ? "Ann" : "ANN", "nope")).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
    }
    clock.advance(60_000);
    const locked = logIn();
    await expect(locked).rejects.toBeInstanceOf(RateLimitedError);
    await expect(locked).rejects.toMatchObject({ retryAfterMs: 14 * 60_000 });
    expect((await logIn("Ann", "hunter22", { address: "192.0.2.1" })).user.id).toBe("ann");
    clock.advance(14 * 60_000);
    expect((await logIn()).user.id).toBe("ann");
  });

  test("100 attempts in 15 minutes lock an account for every address", async () => {
    const { logIn, addAnn } = setup();
    addAnn();
    for (let i = 0; i < 100; i++) {
      await expect(logIn("Ann", "nope", { address: `192.0.2.${i}` })).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
    }
    await expect(logIn("Ann", "hunter22", { address: "198.51.100.1" })).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });

  test("other people's attempts don't lock out an address the player logged in from", async () => {
    const { logIn, addAnn } = setup();
    addAnn();
    await logIn();
    for (let i = 0; i < 100; i++) {
      await logIn("Ann", "nope", { address: `192.0.2.${i}` }).catch(() => {});
    }
    await expect(logIn("Ann", "hunter22", { address: "198.51.100.1" })).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    expect((await logIn()).user.id).toBe("ann");
    // The limit per address still holds there.
    for (let i = 0; i < 8; i++) await logIn("Ann", "nope").catch(() => {});
    await expect(logIn()).rejects.toBeInstanceOf(RateLimitedError);
  });

  test("a login that overlaps a password reset gets no session", async () => {
    let duringVerify = async () => {};
    const { accounts, sessions, logIn, addAnn } = setup({
      ...fakePasswordHasher,
      verify: async (password, hash) => {
        await duringVerify();
        return fakePasswordHasher.verify(password, hash);
      },
    });
    addAnn();
    const token = await linkToken(accounts);
    duringVerify = () => accounts.resetPassword(token, "new-password");
    await expect(logIn()).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(await sessions.authenticate("session-1")).toBeNull();
  });
});

describe("AccountManager reset links and deletion", () => {
  test("a link sets the new password once and logs out everywhere", async () => {
    const { accounts, sessions, logIn, addAnn } = setup();
    addAnn();
    await logIn();
    expect(await accounts.createResetLink("ann")).toEqual({
      username: "Ann",
      url: "http://web.test/reset-password#token=link-1",
      expiresAt: 1_000_000 + RESET_TOKEN_TTL_MS,
    });
    // Nothing changes until the link is used.
    expect(await sessions.authenticate("session-1")).not.toBeNull();
    await accounts.resetPassword("link-1", "new-password");
    expect(await sessions.authenticate("session-1")).toBeNull();
    await expect(logIn()).rejects.toBeInstanceOf(InvalidCredentialsError);
    await logIn("Ann", "new-password");
    await expect(accounts.resetPassword("link-1", "again-again")).rejects.toBeInstanceOf(
      InvalidTokenError,
    );
  });

  test("links expire after a day, and a new one replaces the last", async () => {
    const { clock, accounts, addAnn } = setup();
    addAnn();
    const first = await linkToken(accounts);
    const second = await linkToken(accounts);
    for (const token of [first, "made-up"]) {
      await expect(accounts.resetPassword(token, "new-password")).rejects.toBeInstanceOf(
        InvalidTokenError,
      );
    }
    clock.advance(RESET_TOKEN_TTL_MS - 1);
    await accounts.resetPassword(second, "new-password");
    const third = await linkToken(accounts);
    clock.advance(RESET_TOKEN_TTL_MS);
    await expect(accounts.resetPassword(third, "new-password")).rejects.toBeInstanceOf(
      InvalidTokenError,
    );
  });

  test("only approved accounts get a link", async () => {
    const { accounts, signUp } = setup();
    await signUp();
    expect(await accounts.createResetLink("Ann")).toBeNull();
    expect(await accounts.createResetLink("nobody")).toBeNull();
  });

  test("deleteAccount needs the password, then removes the user", async () => {
    const { users, accounts, sessions, logIn, addAnn } = setup();
    addAnn();
    await logIn();
    await expect(accounts.deleteAccount("ann", "nope")).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(users.get("ann")).not.toBeNull();
    await accounts.deleteAccount("ann", "hunter22");
    expect(users.get("ann")).toBeNull();
    expect(await sessions.authenticate("session-1")).toBeNull();
    await expect(accounts.deleteAccount("ann", "hunter22")).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
  });

  test("deleteAccount allows 10 attempts in 15 minutes, counted apart from logins", async () => {
    const { accounts, logIn, addAnn } = setup();
    addAnn();
    for (let i = 0; i < 10; i++) {
      await expect(accounts.deleteAccount("ann", "nope")).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
    }
    await expect(accounts.deleteAccount("ann", "hunter22")).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    expect((await logIn()).user.id).toBe("ann");
  });
});
