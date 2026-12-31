// Prints a one-time password reset link, for when no admin can log in to make one on the admin page
// (PRD FR-20). Run from the repo root, so the root settings apply:
//   bun run reset-link <username>
import { systemClock } from "../src/adapters/clock.ts";
import { openDatabase } from "../src/adapters/db/database.ts";
import { SqliteResetTokenRepository } from "../src/adapters/db/reset-token-repository.ts";
import { SqliteSessionRepository } from "../src/adapters/db/session-repository.ts";
import { SqliteUserRepository } from "../src/adapters/db/user-repository.ts";
import { argon2idHasher } from "../src/adapters/password-hasher.ts";
import { randomToken } from "../src/adapters/random-token.ts";
import { MemoryRateLimiter } from "../src/adapters/rate-limiter.ts";
import { loadConfig } from "../src/config.ts";
import { AccountManager } from "../src/managers/account-manager.ts";
import { SessionManager } from "../src/managers/session-manager.ts";

const usernames = process.argv.slice(2);
if (usernames.length !== 1) {
  console.error("Usage: bun run reset-link <username>");
  process.exit(2);
}

const config = loadConfig(process.env);
const db = openDatabase(config.databasePath);
const users = new SqliteUserRepository(db);
const accounts = new AccountManager({
  users,
  tokens: new SqliteResetTokenRepository(db),
  sessions: new SessionManager({
    sessions: new SqliteSessionRepository(db),
    users,
    clock: systemClock,
    newToken: randomToken,
    ttlMs: config.sessionTtlMs,
  }),
  passwords: argon2idHasher,
  limiter: new MemoryRateLimiter(systemClock),
  clock: systemClock,
  newId: () => crypto.randomUUID(),
  newToken: randomToken,
  publicUrl: config.publicUrl,
});
const link = await accounts.createResetLink(usernames[0]);
db.close();
if (link === null) {
  console.error(`No approved account named ${usernames[0]}.`);
  process.exit(1);
}
console.log(
  `Sets a new password for ${link.username}, once, until ${new Date(link.expiresAt).toISOString()}:`,
);
console.log(link.url);
