import { expect, test } from "bun:test";
import { MemoryBlobStore } from "../src/adapters/blob/memory-blob-store.ts";
import { openDatabase } from "../src/adapters/db/database.ts";
import { countRows, resetPuzzles } from "./reset-puzzles.ts";

/** A database with one row in every table about puzzles, and an account with a session. */
async function seeded() {
  const db = openDatabase(":memory:");
  const blobs = new MemoryBlobStore();
  db.run(
    "INSERT INTO users (id, username, password_hash, is_admin, created_at, approved_at) VALUES ('u', 'player-jo', 'h', 1, 0, 0)",
  );
  db.run(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('s', 'u', 0, 9)",
  );
  const puzzle = db.query(
    "INSERT INTO puzzles (id, width, height, clues, origin, status, solution_key, trace_key, created_at) VALUES ($id, 1, 1, '.', 'generated', 'published', $solution, $trace, 0)",
  );
  puzzle.run({ id: "p", solution: "puzzles/p/solution.txt", trace: "puzzles/p/trace.json" });
  puzzle.run({ id: "q", solution: "puzzles/q/solution.txt", trace: null });
  for (const key of ["puzzles/p/solution.txt", "puzzles/p/trace.json", "puzzles/q/solution.txt"]) {
    await blobs.put(key, "x", "text/plain");
  }
  db.run(
    "INSERT INTO jobs (id, kind, payload, status, created_at) VALUES ('j', 'generate', '{}', 'done', 0)",
  );
  db.run(
    "INSERT INTO dailies (day, size, attempt, job_id, puzzle_id, created_at) VALUES ('2026-12-31', 5, 0, 'j', 'p', 0)",
  );
  db.run(
    "INSERT INTO attempts (user_id, puzzle_id, day, area, started_at, assisted, ranked) VALUES ('u', 'p', '2026-12-31', 1, 0, 0, 0)",
  );
  db.run(
    "INSERT INTO progress (user_id, puzzle_id, edges, elapsed_ms, solved, assisted, version, device, created_at, updated_at) VALUES ('u', 'p', '0000', 1, 0, 0, 1, 'd', 0, 0)",
  );
  db.run(
    "INSERT INTO submissions (id, user_id, width, height, clues, status, verdict, puzzle_id, created_at) VALUES ('m', 'u', 1, 1, '.', 'published', 'unique', 'q', 0)",
  );
  db.run(
    "INSERT INTO reports (puzzle_id, reporter_id, reason, created_at) VALUES ('q', 'u', 'dull', 0)",
  );
  return { db, blobs };
}

const count = (db: ReturnType<typeof openDatabase>, table: string) =>
  db.query<{ n: number }, []>(`SELECT count(*) AS n FROM ${table}`).get()?.n;

test("deletes every puzzle, what belongs to it and its blobs, and keeps accounts and logins", async () => {
  const { db, blobs } = await seeded();
  expect(Object.values(countRows(db))).toEqual([1, 1, 1, 1, 1, 1, 2]);
  expect(await resetPuzzles(db, blobs)).toBe(3);
  expect(Object.values(countRows(db)).every((n) => n === 0)).toBe(true);
  expect(blobs.blobs.size).toBe(0);
  expect([count(db, "users"), count(db, "sessions")]).toEqual([1, 1]);
});

test("when the blob store fails, the rows stay, so a second run finishes", async () => {
  const { db, blobs } = await seeded();
  const remove = blobs.delete.bind(blobs);
  blobs.delete = async () => {
    throw new Error("blob store down");
  };
  await expect(resetPuzzles(db, blobs)).rejects.toThrow("blob store down");
  expect(count(db, "puzzles")).toBe(2);
  blobs.delete = remove;
  await resetPuzzles(db, blobs);
  expect(count(db, "puzzles")).toBe(0);
});
