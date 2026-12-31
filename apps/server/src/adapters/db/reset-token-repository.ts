import type { Database } from "bun:sqlite";
import type { ResetTokenRecord } from "../../domain.ts";
import type { ResetTokenRepository } from "../../ports.ts";

// A type alias, not an interface, so it satisfies bun:sqlite's binding type.
type TokenRow = {
  token_hash: string;
  user_id: string;
  expires_at: number;
};

const COLUMNS = "token_hash, user_id, expires_at";

/** Password reset tokens in SQLite, keyed by the token's hash, one per user. */
export class SqliteResetTokenRepository implements ResetTokenRepository {
  readonly #replace;
  readonly #take;
  readonly #deleteExpired;

  constructor(db: Database) {
    // OR REPLACE drops the user's earlier row: user_id is unique.
    this.#replace = db.query<void, TokenRow>(
      `INSERT OR REPLACE INTO reset_tokens (${COLUMNS}) VALUES ($token_hash, $user_id, $expires_at)`,
    );
    this.#take = db.query<TokenRow, { hash: string }>(
      `DELETE FROM reset_tokens WHERE token_hash = $hash RETURNING ${COLUMNS}`,
    );
    this.#deleteExpired = db.query<void, { now: number }>(
      "DELETE FROM reset_tokens WHERE expires_at <= $now",
    );
  }

  replace(t: ResetTokenRecord): void {
    this.#replace.run({
      token_hash: t.tokenHash,
      user_id: t.userId,
      expires_at: t.expiresAt,
    });
  }

  take(tokenHash: string): ResetTokenRecord | null {
    const row = this.#take.get({ hash: tokenHash });
    return row === null
      ? null
      : {
          tokenHash: row.token_hash,
          userId: row.user_id,
          expiresAt: row.expires_at,
        };
  }

  deleteExpired(now: number): void {
    this.#deleteExpired.run({ now });
  }
}
