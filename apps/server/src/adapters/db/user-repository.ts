import type { Database } from "bun:sqlite";
import type { UserRecord } from "../../domain.ts";
import type { UserRepository } from "../../ports.ts";

// A type alias, not an interface, so it satisfies bun:sqlite's binding type.
type UserRow = {
  id: string;
  username: string;
  password_hash: string;
  approved_at: number | null;
  is_admin: number;
  created_at: number;
};

const COLUMNS = "id, username, password_hash, approved_at, is_admin, created_at";

/**
 * Users in SQLite, sign-ups waiting for approval among them (`approved_at` null). The username
 * column compares ignoring ASCII case. Deleting a user cascades to their sessions, reset link and
 * gameplay rows.
 */
export class SqliteUserRepository implements UserRepository {
  readonly #insert;
  readonly #get;
  readonly #getByUsername;
  readonly #setPasswordHash;
  readonly #setAdmin;
  readonly #delete;
  readonly #listRequests;
  readonly #countRequests;
  readonly #approve;
  readonly #deleteRequest;
  readonly #deleteRequestsBefore;

  constructor(db: Database) {
    this.#insert = db.query<void, UserRow>(
      `INSERT INTO users (${COLUMNS}) VALUES ($id, $username, $password_hash, $approved_at, $is_admin, $created_at) ON CONFLICT (username) DO NOTHING`,
    );
    this.#get = db.query<UserRow, { id: string }>(`SELECT ${COLUMNS} FROM users WHERE id = $id`);
    this.#getByUsername = db.query<UserRow, { username: string }>(
      `SELECT ${COLUMNS} FROM users WHERE username = $username`,
    );
    this.#setPasswordHash = db.query<void, { id: string; hash: string }>(
      "UPDATE users SET password_hash = $hash WHERE id = $id",
    );
    this.#setAdmin = db.query<void, { id: string; admin: number }>(
      "UPDATE users SET is_admin = $admin WHERE id = $id",
    );
    this.#delete = db.query<void, { id: string }>("DELETE FROM users WHERE id = $id");
    this.#listRequests = db.query<UserRow, []>(
      `SELECT ${COLUMNS} FROM users WHERE approved_at IS NULL ORDER BY created_at, id`,
    );
    this.#countRequests = db.query<{ n: number }, []>(
      "SELECT count(*) AS n FROM users WHERE approved_at IS NULL",
    );
    this.#approve = db.query<void, { id: string; at: number }>(
      "UPDATE users SET approved_at = $at WHERE id = $id AND approved_at IS NULL",
    );
    this.#deleteRequest = db.query<void, { id: string }>(
      "DELETE FROM users WHERE id = $id AND approved_at IS NULL",
    );
    this.#deleteRequestsBefore = db.query<void, { before: number }>(
      "DELETE FROM users WHERE approved_at IS NULL AND created_at <= $before",
    );
  }

  insert(user: UserRecord): boolean {
    return this.#insert.run(toRow(user)).changes === 1;
  }

  get(id: string): UserRecord | null {
    const row = this.#get.get({ id });
    return row === null ? null : fromRow(row);
  }

  getByUsername(username: string): UserRecord | null {
    const row = this.#getByUsername.get({ username });
    return row === null ? null : fromRow(row);
  }

  setPasswordHash(id: string, passwordHash: string): void {
    this.#setPasswordHash.run({ id, hash: passwordHash });
  }

  setAdmin(id: string, isAdmin: boolean): void {
    this.#setAdmin.run({ id, admin: isAdmin ? 1 : 0 });
  }

  delete(id: string): void {
    this.#delete.run({ id });
  }

  listRequests(): UserRecord[] {
    return this.#listRequests.all().map(fromRow);
  }

  countRequests(): number {
    return this.#countRequests.get()?.n ?? 0;
  }

  approve(id: string, at: number): boolean {
    return this.#approve.run({ id, at }).changes === 1;
  }

  deleteRequest(id: string): boolean {
    return this.#deleteRequest.run({ id }).changes === 1;
  }

  deleteRequestsBefore(before: number): void {
    this.#deleteRequestsBefore.run({ before });
  }
}

function toRow(u: UserRecord): UserRow {
  return {
    id: u.id,
    username: u.username,
    password_hash: u.passwordHash,
    approved_at: u.approvedAt,
    is_admin: u.isAdmin ? 1 : 0,
    created_at: u.createdAt,
  };
}

function fromRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    approvedAt: row.approved_at,
    isAdmin: row.is_admin === 1,
    createdAt: row.created_at,
  };
}
