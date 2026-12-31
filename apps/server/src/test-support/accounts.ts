import type { Database } from "bun:sqlite";
import { SqliteResetTokenRepository } from "../adapters/db/reset-token-repository.ts";
import { SqliteSessionRepository } from "../adapters/db/session-repository.ts";
import { SqliteUserRepository } from "../adapters/db/user-repository.ts";
import { MemoryRateLimiter } from "../adapters/rate-limiter.ts";
import { AccountManager } from "../managers/account-manager.ts";
import { SessionManager } from "../managers/session-manager.ts";
import type { Clock } from "../ports.ts";
import { fakePasswordHasher, sequentialIds, testUser } from "./fakes.ts";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The account side of the API for route tests: SQLite repositories on `db`, fake password
 * hashing. Spread the result into `createApp`'s deps.
 */
export function accountDeps(db: Database, clock: Clock) {
  const users = new SqliteUserRepository(db);
  const sessions = new SessionManager({
    sessions: new SqliteSessionRepository(db),
    users,
    clock,
    newToken: sequentialIds("token"),
    ttlMs: SESSION_TTL_MS,
  });
  const limiter = new MemoryRateLimiter(clock);
  const newId = sequentialIds("u");
  const accounts = new AccountManager({
    users,
    tokens: new SqliteResetTokenRepository(db),
    sessions,
    passwords: fakePasswordHasher,
    limiter,
    clock,
    newId,
    newToken: sequentialIds("link"),
    publicUrl: "http://web.test",
  });
  /** Adds an account that an admin has approved, with the password `hunter22`. */
  const addAccount = (username: string, options: { admin?: boolean } = {}) => {
    const user = testUser(newId(), { username, isAdmin: options.admin ?? false });
    users.insert(user);
    return user;
  };
  return {
    accounts,
    sessions,
    limiter,
    trafficLimiter: new MemoryRateLimiter(clock),
    trustProxy: false,
    users,
    addAccount,
  };
}
