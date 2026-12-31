import type { UserRecord } from "../domain.ts";
import type {
  Clock,
  PasswordHasher,
  RateLimiter,
  RateRule,
  ResetTokenRepository,
  UserRepository,
} from "../ports.ts";
import { DAY_MS } from "./days.ts";
import {
  AwaitingApprovalError,
  InvalidCredentialsError,
  InvalidTokenError,
  RateLimitedError,
  UsernameNotAllowedError,
  UsernameTakenError,
  WaitingListFullError,
} from "./errors.ts";
import { hashToken } from "./hash-token.ts";
import type { NewSession, SessionManager } from "./session-manager.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Login attempts at one account from one address, and at one account from anywhere. Usernames are
 * public, so a strict limit for everyone together would let anyone lock a player out; the loose one
 * still slows guessing spread over many addresses (DECISIONS, WT33 "Login limits").
 */
const LOGIN_PER_ADDRESS: RateRule = { limit: 10, windowMs: 15 * MINUTE };
const LOGIN_PER_ACCOUNT: RateRule = { limit: 100, windowMs: 15 * MINUTE };
/**
 * One successful login marks an address as the player's own, which the limit from anywhere then
 * leaves out, so other people's attempts can't lock the player out there.
 */
const OWN_ADDRESS: RateRule = { limit: 1, windowMs: 30 * DAY_MS };
/** Attempts to delete one account. */
const DELETE_PER_ACCOUNT: RateRule = { limit: 10, windowMs: 15 * MINUTE };
/** Sign-ups put on the waiting list per address, so one client can't fill it. */
export const REQUESTS_PER_ADDRESS: RateRule = { limit: 3, windowMs: DAY_MS };
/** Sign-ups that may wait for an admin at once; more are refused. */
export const MAX_WAITING = 50;
/** A sign-up nobody answers is deleted after this long. */
export const REQUEST_TTL_MS = 14 * DAY_MS;
/** Longer than a mailed link would need: an admin passes it on by hand. */
export const RESET_TOKEN_TTL_MS = 24 * HOUR;

/** Names that would confuse a leaderboard ("You" marks the viewer's own row). */
const RESERVED = new Set(["you", "anonymous"]);

/** Parts that would let a name pass for staff, anywhere in it. */
const RESERVED_PARTS = ["admin", "loophole", "moderator", "official"];

function reserved(username: string): boolean {
  const lower = username.toLowerCase();
  return RESERVED.has(lower) || RESERVED_PARTS.some((part) => lower.includes(part));
}

export interface AccountManagerDeps {
  readonly users: UserRepository;
  readonly tokens: ResetTokenRepository;
  readonly sessions: SessionManager;
  readonly passwords: PasswordHasher;
  readonly limiter: RateLimiter;
  readonly clock: Clock;
  readonly newId: () => string;
  /** A new random token (256 bits). */
  readonly newToken: () => string;
  /** Origin of the web app, without a trailing slash, for reset links. */
  readonly publicUrl: string;
}

export interface SignUpRequest {
  /** Already checked for length and characters. */
  readonly username: string;
  readonly password: string;
  /** What rate limits count the client by (`clientKey`). */
  readonly address: string;
}

export interface LogInRequest {
  readonly username: string;
  readonly password: string;
  /** What rate limits count the client by (`clientKey`). */
  readonly address: string;
  /** The session cookie sent with the request, whose session the new one replaces. */
  readonly previousToken: string | null;
}

export interface ResetLink {
  readonly username: string;
  readonly url: string;
  readonly expiresAt: number;
}

/**
 * Sign-up, approval, login, password resets and account deletion (PRD FR-18 to FR-20, NFR-6). A
 * sign-up is a user with no `approvedAt`. Sessions start only here and only for approved accounts,
 * so a player who is waiting is a guest everywhere and no other code checks for approval.
 * Usernames are public, so sign-up says when one is taken; login doesn't say what was wrong.
 */
export class AccountManager {
  readonly #deps: AccountManagerDeps;
  #dummyHash: Promise<string> | null = null;

  constructor(deps: AccountManagerDeps) {
    this.#deps = deps;
  }

  /**
   * Puts a sign-up on the waiting list. Throws `UsernameNotAllowedError`, `UsernameTakenError`,
   * `WaitingListFullError` or `RateLimitedError`.
   */
  async signUp({ username, password, address }: SignUpRequest): Promise<void> {
    const { users, passwords, limiter, clock, newId } = this.#deps;
    if (reserved(username)) throw new UsernameNotAllowedError(username);
    // Before the costly hash, and again after it, when other sign-ups may have come in.
    this.#checkRoom(username, address);
    const passwordHash = await passwords.hash(password);
    this.#checkRoom(username, address);
    const stored = users.insert({
      id: newId(),
      username,
      passwordHash,
      approvedAt: null,
      isAdmin: false,
      createdAt: clock.now(),
    });
    if (!stored) throw new UsernameTakenError();
    limiter.hit(`request:${address}`, REQUESTS_PER_ADDRESS);
  }

  #checkRoom(username: string, address: string): void {
    const { users, limiter } = this.#deps;
    const decision = limiter.peek(`request:${address}`, REQUESTS_PER_ADDRESS);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterMs);
    this.#deleteOldRequests();
    if (users.getByUsername(username) !== null) throw new UsernameTakenError();
    if (users.countRequests() >= MAX_WAITING) throw new WaitingListFullError();
  }

  #deleteOldRequests(): void {
    this.#deps.users.deleteRequestsBefore(this.#deps.clock.now() - REQUEST_TTL_MS);
  }

  /** The sign-ups waiting for an admin, oldest first. */
  listRequests(): UserRecord[] {
    this.#deleteOldRequests();
    return this.#deps.users.listRequests();
  }

  /** Lets a waiting player in. False when no such sign-up is waiting. */
  approve(userId: string): boolean {
    return this.#deps.users.approve(userId, this.#deps.clock.now());
  }

  /** Deletes a waiting sign-up. False when none is waiting; an approved account is never deleted. */
  decline(userId: string): boolean {
    return this.#deps.users.deleteRequest(userId);
  }

  /**
   * Checks the password and starts a new session, ending the one sent with the request (a new token
   * on every login). Throws `InvalidCredentialsError`, `RateLimitedError`, or, once the password
   * proved right, `AwaitingApprovalError`.
   */
  async logIn(request: LogInRequest): Promise<{ user: UserRecord; session: NewSession }> {
    const { users, sessions, limiter } = this.#deps;
    const name = request.username.toLowerCase();
    const ownAddress = `own:${request.address}:${name}`;
    // The name comes last and each count has its own prefix: a made-up name such as "ann:192.0.2.1"
    // must not add to another count.
    this.#limit(`login-here:${request.address}:${name}`, LOGIN_PER_ADDRESS);
    // Still "allowed" means that nobody has logged in to this account from here.
    if (limiter.peek(ownAddress, OWN_ADDRESS).allowed) {
      this.#limit(`login-anywhere:${name}`, LOGIN_PER_ACCOUNT);
    }
    this.#deleteOldRequests();
    const user = users.getByUsername(request.username);
    if (!(await this.#checkPassword(user, request.password)) || user === null) {
      throw new InvalidCredentialsError();
    }
    if (user.approvedAt === null) throw new AwaitingApprovalError();
    const session = await sessions.create(user.id);
    // A reset that ran since the user was read may have ended the sessions before this one existed.
    if (users.get(user.id)?.passwordHash !== user.passwordHash) {
      await sessions.end(session.token);
      throw new InvalidCredentialsError();
    }
    limiter.hit(ownAddress, OWN_ADDRESS);
    if (request.previousToken !== null) await sessions.end(request.previousToken);
    return { user, session };
  }

  /**
   * Makes a one-time link that sets a new password, for an admin to pass on; it replaces the
   * account's earlier link. Null when no approved account has this username.
   */
  async createResetLink(username: string): Promise<ResetLink | null> {
    const { users, tokens, clock, newToken, publicUrl } = this.#deps;
    const user = users.getByUsername(username);
    if (user === null || user.approvedAt === null) return null;
    const now = clock.now();
    tokens.deleteExpired(now);
    const token = newToken();
    const expiresAt = now + RESET_TOKEN_TTL_MS;
    tokens.replace({
      tokenHash: await hashToken(token),
      userId: user.id,
      expiresAt,
    });
    return {
      username: user.username,
      url: `${publicUrl}/reset-password#token=${token}`,
      expiresAt,
    };
  }

  /**
   * Sets a new password from a reset link, which then stops working, and ends every session of the
   * account. Throws `InvalidTokenError`.
   */
  async resetPassword(token: string, password: string): Promise<void> {
    const { users, tokens, passwords, sessions, clock } = this.#deps;
    const record = tokens.take(await hashToken(token));
    if (record === null || record.expiresAt <= clock.now()) throw new InvalidTokenError();
    users.setPasswordHash(record.userId, await passwords.hash(password));
    sessions.endAll(record.userId);
  }

  /**
   * Deletes the account and everything stored for it (NFR-6), after checking the password. Throws
   * `InvalidCredentialsError` or `RateLimitedError`.
   */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const { users } = this.#deps;
    this.#limit(`delete:${userId}`, DELETE_PER_ACCOUNT);
    if (!(await this.#checkPassword(users.get(userId), password))) {
      throw new InvalidCredentialsError();
    }
    users.delete(userId);
  }

  /** Verifies against a throwaway hash when there is no user, so unknown usernames take as long. */
  async #checkPassword(user: UserRecord | null, password: string): Promise<boolean> {
    const { passwords } = this.#deps;
    if (user !== null) return passwords.verify(password, user.passwordHash);
    this.#dummyHash ??= passwords.hash("not anybody's password");
    await passwords.verify(password, await this.#dummyHash);
    return false;
  }

  #limit(key: string, rule: RateRule): void {
    const decision = this.#deps.limiter.hit(key, rule);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterMs);
  }
}
