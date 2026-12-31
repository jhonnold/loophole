import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, openDatabase } from "./database.ts";

describe("openDatabase and migrate", () => {
  test("creates the tables and records each migration once", () => {
    const db = openDatabase(":memory:");
    const tables = db
      .query<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all()
      .map((r) => r.name);
    expect(tables).toEqual([
      "attempts",
      "dailies",
      "jobs",
      "progress",
      "puzzles",
      "reports",
      "reset_tokens",
      "schema_migrations",
      "sessions",
      "submissions",
      "users",
    ]);
    migrate(db);
    const versions = db
      .query<{ version: number }, []>("SELECT version FROM schema_migrations")
      .all();
    // 003 was set aside for hints, which needed no table.
    expect(versions).toEqual([
      { version: 1 },
      { version: 2 },
      { version: 4 },
      { version: 5 },
      { version: 6 },
      { version: 7 },
      { version: 8 },
      { version: 9 },
      { version: 10 },
      { version: 11 },
      { version: 12 },
      { version: 13 },
      { version: 14 },
    ]);
  });

  test("applies new numbered files in numeric order and skips applied ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "loophole-migrations-"));
    try {
      writeFileSync(join(dir, "2_second.sql"), "INSERT INTO t (v) VALUES ('second');");
      writeFileSync(join(dir, "10_third.sql"), "INSERT INTO t (v) VALUES ('third');");
      writeFileSync(
        join(dir, "1_first.sql"),
        "CREATE TABLE t (v TEXT); INSERT INTO t (v) VALUES ('first');",
      );
      writeFileSync(join(dir, "notes.txt"), "not a migration");
      const db = new Database(":memory:", { strict: true });
      migrate(db, dir);
      migrate(db, dir);
      const rows = db.query<{ v: string }, []>("SELECT v FROM t ORDER BY rowid").all();
      expect(rows.map((r) => r.v)).toEqual(["first", "second", "third"]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("refuses two migrations with the same number, before running either", () => {
    const dir = mkdtempSync(join(tmpdir(), "loophole-migrations-"));
    try {
      writeFileSync(join(dir, "002_users.sql"), "CREATE TABLE users (id INTEGER) STRICT;");
      writeFileSync(join(dir, "002_progress.sql"), "CREATE TABLE progress (id INTEGER) STRICT;");
      const db = new Database(":memory:", { strict: true });
      expect(() => migrate(db, dir)).toThrow(
        /Duplicate migration number 2: 002_\w+\.sql, 002_\w+\.sql/,
      );
      const tables = db
        .query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all();
      expect(tables.map((r) => r.name)).toEqual(["schema_migrations"]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("a migration may rebuild a table others refer to, but not leave rows without a parent", () => {
    const dir = mkdtempSync(join(tmpdir(), "loophole-migrations-"));
    try {
      writeFileSync(
        join(dir, "1_tables.sql"),
        "CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p INTEGER REFERENCES p (id) ON DELETE CASCADE); INSERT INTO p VALUES (1); INSERT INTO c VALUES (1);",
      );
      writeFileSync(
        join(dir, "2_rebuild.sql"),
        "CREATE TABLE p2 (id INTEGER PRIMARY KEY); INSERT INTO p2 SELECT id FROM p; DROP TABLE p; ALTER TABLE p2 RENAME TO p;",
      );
      const db = new Database(":memory:", { strict: true });
      db.run("PRAGMA foreign_keys = ON");
      migrate(db, dir);
      expect(db.query("SELECT p FROM c").all()).toEqual([{ p: 1 }]);

      writeFileSync(join(dir, "3_orphan.sql"), "DELETE FROM p;");
      expect(() => migrate(db, dir)).toThrow(/3_orphan\.sql leaves rows/);
      expect(db.query("SELECT id FROM p").all()).toEqual([{ id: 1 }]); // rolled back
      expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("a file database uses write-ahead logging", () => {
    const dir = mkdtempSync(join(tmpdir(), "loophole-db-"));
    try {
      const db = openDatabase(join(dir, "nested", "test.sqlite"));
      const mode = db.query<{ journal_mode: string }, []>("PRAGMA journal_mode").get();
      expect(mode?.journal_mode).toBe("wal");
      db.close();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  // Separate processes, as the API and the worker are. Threads would not do: bun:sqlite's table of
  // open databases is shared by a process's threads without a lock, so two threads opening at the
  // same moment can get the same connection (DECISIONS, "Concurrent-open tests use processes").
  test("several processes opening a new file at once all succeed in WAL mode", async () => {
    const script = new URL("../../test-support/open-child.ts", import.meta.url).pathname;
    for (let trial = 0; trial < 5; trial++) {
      const dir = mkdtempSync(join(tmpdir(), "loophole-open-"));
      try {
        const path = join(dir, "new.sqlite");
        const children = Array.from({ length: 4 }, () =>
          Bun.spawn([process.execPath, script, path], { stdout: "pipe", stderr: "inherit" }),
        );
        const modes = await Promise.all(
          children.map(async (child) => (await new Response(child.stdout).text()).trim()),
        );
        expect(modes).toEqual(["wal", "wal", "wal", "wal"]);
      } finally {
        rmSync(dir, { recursive: true });
      }
    }
  }, 30_000);
});
