import { describe, expect, test } from "bun:test";
import { createPuzzle, NO_CLUE } from "@loophole/core";
import type { ProgressRecord } from "../../domain.ts";
import { testUser } from "../../test-support/fakes.ts";
import { openDatabase } from "./database.ts";
import { SqliteProgressRepository } from "./progress-repository.ts";
import { SqlitePuzzleRepository } from "./puzzle-repository.ts";
import { SqliteUserRepository } from "./user-repository.ts";

function setup() {
  const db = openDatabase(":memory:");
  const users = new SqliteUserRepository(db);
  for (const id of ["u1", "u2"]) {
    users.insert(testUser(id));
  }
  const puzzles = new SqlitePuzzleRepository(db);
  for (const id of ["p1", "p2", "p3"]) {
    puzzles.insert({
      id,
      puzzle: createPuzzle(2, 2),
      origin: "generated",
      builtin: false,
      status: "published",
      level: "hard",
      solutionKey: `puzzles/${id}/solution.txt`,
      traceKey: null,
      createdAt: 0,
      creatorId: null,
      releaseAt: null,
    });
  }
  return { db, users, repo: new SqliteProgressRepository(db) };
}

function record(changes: Partial<ProgressRecord> = {}): ProgressRecord {
  return {
    userId: "u1",
    puzzleId: "p1",
    edges: "100000000000",
    shades: null,
    elapsedMs: 4200,
    solved: false,
    assisted: true,
    version: 1,
    device: "d1",
    createdAt: 10,
    updatedAt: 20,
    ...changes,
  };
}

describe("SqliteProgressRepository", () => {
  test("get returns what put stored; put replaces; delete removes", () => {
    const { repo } = setup();
    expect(repo.get("u1", "p1")).toBeNull();
    repo.put(record());
    expect(repo.get("u1", "p1")).toEqual(record());
    repo.put(record({ edges: "112211121121", solved: true, updatedAt: 30 }));
    expect(repo.get("u1", "p1")).toEqual(
      record({ edges: "112211121121", solved: true, updatedAt: 30 }),
    );
    expect(repo.get("u2", "p1")).toBeNull();
    repo.put(record({ shades: "1200" }));
    expect(repo.get("u1", "p1")?.shades).toBe("1200");
    repo.delete("u1", "p1");
    expect(repo.get("u1", "p1")).toBeNull();
  });

  test("listUnsolved gives one user's unsolved records, newest first, a page at a time", () => {
    const { repo } = setup();
    repo.put(record({ puzzleId: "p1", updatedAt: 10 }));
    repo.put(record({ puzzleId: "p2", updatedAt: 30 }));
    repo.put(record({ puzzleId: "p3", updatedAt: 20, solved: true }));
    repo.put(record({ userId: "u2", puzzleId: "p1", updatedAt: 40 }));
    const ids = (offset: number, limit: number) => {
      const page = repo.listUnsolved("u1", { offset, limit }, 0);
      return { ids: page.items.map((e) => e.record.puzzleId), total: page.total };
    };
    expect(ids(0, 10)).toEqual({ ids: ["p2", "p1"], total: 2 });
    expect(ids(0, 1)).toEqual({ ids: ["p2"], total: 2 });
    expect(ids(1, 1)).toEqual({ ids: ["p1"], total: 2 });
  });

  test("listUnsolved says each puzzle's size, clues, source, level and daily day, and skips those not in the library", () => {
    const { db, repo } = setup();
    const puzzles = new SqlitePuzzleRepository(db);
    const base = {
      puzzle: createPuzzle(3, 2, [3, NO_CLUE, NO_CLUE, NO_CLUE, NO_CLUE, 0]),
      origin: "generated" as const,
      builtin: false,
      status: "published" as const,
      level: "easy" as const,
      traceKey: null,
      createdAt: 0,
      creatorId: null,
      releaseAt: null,
    };
    puzzles.insert({ ...base, id: "small-7", builtin: true, solutionKey: "k" });
    puzzles.insert({ ...base, id: "made", origin: "submitted", level: "hard", solutionKey: "k" });
    puzzles.insert({ ...base, id: "daily-old", releaseAt: 1000, solutionKey: "k" });
    puzzles.insert({ ...base, id: "daily-new", releaseAt: 5000, solutionKey: "k" });
    puzzles.insert({ ...base, id: "pulled", status: "unpublished", solutionKey: "k" });
    db.run(
      "INSERT INTO dailies (day, size, attempt, job_id, puzzle_id, created_at) VALUES ('2026-11-28', 7, 0, 'j1', 'daily-old', 0), ('2026-12-02', 7, 0, 'j2', 'daily-new', 0)",
    );
    const edges = "0".repeat(17);
    let at = 0;
    for (const puzzleId of ["small-7", "made", "daily-old", "daily-new", "pulled"]) {
      repo.put(record({ puzzleId, edges, updatedAt: ++at }));
    }
    // A daily's day lasts 24 hours from its release.
    const DAY = 86_400_000;
    const page = repo.listUnsolved("u1", { offset: 0, limit: 10 }, 4000 + DAY);
    const board = { width: 3, height: 2, clues: "3....0" };
    expect(page.total).toBe(3);
    expect(
      page.items.map(({ record, ...rest }) => ({ puzzleId: record.puzzleId, ...rest })),
    ).toEqual([
      {
        puzzleId: "daily-old",
        ...board,
        source: "generated",
        level: "easy",
        daily: { day: "2026-11-28", size: 7 },
      },
      { puzzleId: "made", ...board, source: "submitted", level: "hard", daily: null },
      { puzzleId: "small-7", ...board, source: "builtin", level: "easy", daily: null },
    ]);
    // Once the newer daily's day is over too, it is listed.
    expect(repo.listUnsolved("u1", { offset: 0, limit: 1 }, 5000 + DAY)).toMatchObject({
      total: 4,
      items: [{ record: { puzzleId: "daily-new" } }],
    });
  });

  test("deleting the user deletes their progress (NFR-6)", () => {
    const { db, users, repo } = setup();
    repo.put(record());
    repo.put(record({ userId: "u2" }));
    users.delete("u1");
    expect(repo.get("u1", "p1")).toBeNull();
    expect(repo.get("u2", "p1")).not.toBeNull();
    expect(db.query("SELECT count(*) AS n FROM progress").get()).toEqual({ n: 1 });
  });

  test("a record must name an existing user and puzzle and hold only 0, 1 and 2", () => {
    const { repo } = setup();
    expect(() => repo.put(record({ userId: "ghost" }))).toThrow(/FOREIGN KEY/);
    expect(() => repo.put(record({ puzzleId: "ghost" }))).toThrow(/FOREIGN KEY/);
    expect(() => repo.put(record({ edges: "10000000000x" }))).toThrow(/CHECK/);
  });
});
