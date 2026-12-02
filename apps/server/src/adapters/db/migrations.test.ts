import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "./database.ts";

// Migrations that change rows already stored: each test builds the schema as it was before the
// migration from the numbered files, adds rows as the code of that time wrote them, then migrates
// to the latest schema.

const MIGRATIONS = join(import.meta.dir, "migrations");

/** A database with the migrations numbered below `version` applied, and `seed` run on it. */
function migratedFrom(version: number, seed: (db: Database) => void): Database {
  const dir = mkdtempSync(join(tmpdir(), "loophole-migrations-"));
  try {
    for (const f of readdirSync(MIGRATIONS).filter((f) => /^\d+_.+\.sql$/.test(f))) {
      if (Number.parseInt(f, 10) < version) copyFileSync(join(MIGRATIONS, f), join(dir, f));
    }
    const db = new Database(":memory:", { strict: true });
    db.run("PRAGMA foreign_keys = ON");
    migrate(db, dir);
    seed(db);
    migrate(db);
    return db;
  } finally {
    rmSync(dir, { recursive: true });
  }
}

describe("007: levels", () => {
  test("puzzles and attempts stored before levels (level 1) are hard", () => {
    const db = migratedFrom(7, (db) => {
      db.run(
        "INSERT INTO puzzles (id, width, height, clues, level, origin, status, solution_key, created_at) VALUES ('p1', 1, 1, '.', 1, 'generated', 'published', 'k', 1)",
      );
      db.run(
        "INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@example.com', 'h', 1)",
      );
      db.run(
        "INSERT INTO attempts (user_id, puzzle_id, day, area, level, started_at, finished_at, time_ms, assisted, ranked) VALUES ('u1', 'p1', '2026-10-26', 1, 1, 1, 2, 1, 0, 1)",
      );
    });
    expect(db.query("SELECT level FROM puzzles").all()).toEqual([{ level: "hard" }]);
    expect(db.query("SELECT level FROM attempts").all()).toEqual([{ level: "hard" }]);
    expect(() => db.run("UPDATE puzzles SET level = 'expert'")).toThrow(/CHECK constraint/);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  });
});

describe("008: job order", () => {
  test("queued jobs get their priority from their kind and input, and no requester", () => {
    const db = migratedFrom(8, (db) => {
      const job = db.query(
        "INSERT INTO jobs (id, kind, payload, status, created_at) VALUES ($id, $kind, $payload, 'queued', $at)",
      );
      job.run({
        id: "player",
        kind: "generate",
        payload: '{"width":5,"height":5,"seed":"s"}',
        at: 1,
      });
      job.run({
        id: "daily",
        kind: "generate",
        payload: '{"width":7,"height":7,"seed":"s","day":"2026-10-26"}',
        at: 2,
      });
      job.run({ id: "verify", kind: "verify", payload: '{"puzzle":{}}', at: 3 });
    });
    expect(db.query("SELECT id, priority, requester FROM jobs ORDER BY created_at").all()).toEqual([
      { id: "player", priority: 2, requester: null },
      { id: "daily", priority: 1, requester: null },
      { id: "verify", priority: 0, requester: null },
    ]);
  });
});

describe("009: identities", () => {
  test("accounts made before single sign-on have a password, and keep their rows", () => {
    const db = migratedFrom(9, (db) => {
      db.run(
        "INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@example.com', 'h', 1)",
      );
      db.run(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('t', 'u1', 1, 2)",
      );
    });
    expect(db.query("SELECT id, has_password FROM users").all()).toEqual([
      { id: "u1", has_password: 1 },
    ]);
    expect(db.query("SELECT token_hash FROM sessions").all()).toEqual([{ token_hash: "t" }]);
    expect(() => db.run("UPDATE users SET has_password = 2")).toThrow(/CHECK constraint/);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  });
});

describe("011: built-in puzzles", () => {
  test("stored puzzles are not built-in, and their progress, reports and dailies stay", () => {
    const db = migratedFrom(11, (db) => {
      db.run(
        "INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@example.com', 'h', 1)",
      );
      db.run(
        "INSERT INTO puzzles (id, width, height, clues, origin, status, solution_key, created_at, creator_id) VALUES ('p1', 1, 1, '.', 'submitted', 'published', 'k', 1, 'u1')",
      );
      db.run(
        "INSERT INTO puzzles (id, width, height, clues, origin, status, solution_key, created_at, release_at) VALUES ('d1', 1, 1, '.', 'generated', 'published', 'k', 1, 1)",
      );
      db.run(
        "INSERT INTO progress (user_id, puzzle_id, edges, shades, elapsed_ms, solved, assisted, version, device, created_at, updated_at) VALUES ('u1', 'p1', '0000', '0', 5, 0, 0, 1, 'dev', 1, 2)",
      );
      db.run(
        "INSERT INTO reports (puzzle_id, reporter_id, reason, created_at) VALUES ('p1', 'u1', 'r', 1)",
      );
      db.run(
        "INSERT INTO dailies (day, size, attempt, job_id, puzzle_id, created_at) VALUES ('2026-10-26', 1, 0, 'j', 'd1', 1)",
      );
    });
    expect(db.query("SELECT id, builtin FROM puzzles ORDER BY id").all()).toEqual([
      { id: "d1", builtin: 0 },
      { id: "p1", builtin: 0 },
    ]);
    expect(db.query("SELECT puzzle_id, elapsed_ms, shades FROM progress").all()).toEqual([
      { puzzle_id: "p1", elapsed_ms: 5, shades: "0" },
    ]);
    expect(db.query("SELECT puzzle_id FROM reports").all()).toEqual([{ puzzle_id: "p1" }]);
    expect(db.query("SELECT puzzle_id FROM dailies").all()).toEqual([{ puzzle_id: "d1" }]);
    expect(() => db.run("UPDATE puzzles SET builtin = 2")).toThrow(/CHECK constraint/);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  });
});
