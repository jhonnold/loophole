-- Accounts by username, approved by an admin (PRD FR-18 to FR-20, NFR-6; DECISIONS, WT33). No email
-- is stored any more. Dropping `users` would delete every row that belongs to a user if foreign keys
-- were on; `migrate` turns them off.
CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  -- The login name and the public name on leaderboards and puzzles. ASCII, so NOCASE makes it unique
  -- ignoring case.
  username TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(username) BETWEEN 3 AND 20),
  password_hash TEXT NOT NULL,
  -- Null while the sign-up waits for an admin.
  approved_at INTEGER,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  created_at INTEGER NOT NULL
) STRICT;

-- Accounts from before keep the name they chose for leaderboards, or get one from their id, and
-- count as approved. A name from the start of the id that is taken is skipped, and the last insert
-- gives that account one from the end of its id.
INSERT INTO users_new (id, username, password_hash, approved_at, is_admin, created_at)
SELECT u.id, d.name, u.password_hash, u.created_at, u.is_admin, u.created_at
FROM users u JOIN display_names d ON d.user_id = u.id;

INSERT OR IGNORE INTO users_new (id, username, password_hash, approved_at, is_admin, created_at)
SELECT id, 'player-' || substr(id, 1, 13), password_hash, created_at, is_admin, created_at
FROM users WHERE id NOT IN (SELECT id FROM users_new);

INSERT INTO users_new (id, username, password_hash, approved_at, is_admin, created_at)
SELECT id, 'player-' || substr(id, -12), password_hash, created_at, is_admin, created_at
FROM users WHERE id NOT IN (SELECT id FROM users_new);

DROP TABLE display_names;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE INDEX users_waiting ON users (created_at) WHERE approved_at IS NULL;

-- Single-use password reset links made by an admin, stored as SHA-256 hashes; one per user. Links
-- mailed before this no longer work.
DROP TABLE account_tokens;
CREATE TABLE reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
