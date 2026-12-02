import { describe, expect, test } from "bun:test";
import { createPuzzle, serializePuzzle } from "@loophole/core";
import type { LibraryQuery, PuzzleRecord } from "../../domain.ts";
import { openDatabase } from "./database.ts";
import { SqlitePuzzleRepository } from "./puzzle-repository.ts";

/** The ids and total of a library page; filters off, the first 100, for a guest unless given. */
function library(repo: SqlitePuzzleRepository, query: Partial<LibraryQuery> = {}) {
  const page = repo.listLibrary({ viewerId: null, offset: 0, limit: 100, ...query });
  return { ids: page.items.map((e) => e.record.id), total: page.total };
}

/** An empty `width` × `height` puzzle, stored published as `id`. */
function board(id: string, width: number, height: number, createdAt = 1): PuzzleRecord {
  return { ...record(id, createdAt), puzzle: createPuzzle(width, height) };
}

function record(id: string, createdAt: number, status: PuzzleRecord["status"] = "published") {
  const puzzle = createPuzzle(2, 2, [2, 2, 2, -1], {
    seed: `seed-${id}`,
    meta: { generator: "1" },
  });
  const r: PuzzleRecord = {
    id,
    puzzle,
    origin: "generated",
    builtin: false,
    status,
    level: "hard",
    solutionKey: `puzzles/${id}/solution.txt`,
    traceKey: `puzzles/${id}/trace.json`,
    createdAt,
    creatorId: null,
    releaseAt: null,
  };
  return r;
}

describe("SqlitePuzzleRepository", () => {
  test("get returns what insert stored, and null for an unknown id", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    const r = record("a", 1000);
    repo.insert(r);
    const got = repo.get("a");
    expect(got).not.toBeNull();
    expect(serializePuzzle(got?.puzzle ?? r.puzzle)).toEqual({
      v: 1,
      width: 2,
      height: 2,
      clues: "222.",
      seed: "seed-a",
      meta: { generator: "1" },
    });
    expect({ ...got, puzzle: null }).toEqual({ ...r, puzzle: null });
    expect(repo.get("nope")).toBeNull();
  });

  test("a puzzle without seed or generator round-trips", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert({ ...record("b", 1), puzzle: createPuzzle(1, 1, [0]), traceKey: null });
    const got = repo.get("b");
    expect(got && serializePuzzle(got.puzzle)).toEqual({ v: 1, width: 1, height: 1, clues: "0" });
    expect(got?.traceKey).toBeNull();
  });

  test("a loaded puzzle gets meta.level back from the level column, left out at hard", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert({ ...record("easy", 1), level: "easy" });
    // A daily is stored without seed or generator version; its level is kept all the same.
    repo.insert({ ...record("daily", 1), puzzle: createPuzzle(1, 1, [0]), level: "medium" });
    // The column decides, whatever the stored puzzle's meta says.
    const claims = createPuzzle(1, 1, [0], { meta: { level: "easy" } });
    repo.insert({ ...record("claims", 1), puzzle: claims, level: "hard" });
    expect(repo.get("easy")?.level).toBe("easy");
    expect(repo.get("easy")?.puzzle.meta).toEqual({ generator: "1", level: "easy" });
    expect(repo.get("daily")?.puzzle.meta).toEqual({ level: "medium" });
    expect(repo.get("claims")?.puzzle.meta).toBeUndefined();
    expect(repo.get("a")).toBeNull();
    repo.insert(record("a", 1));
    expect(repo.get("a")?.puzzle.meta).toEqual({ generator: "1" });
  });

  test("a built-in puzzle round-trips its flag", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert({ ...record("tiny-5", 1), builtin: true });
    expect(repo.get("tiny-5")?.builtin).toBe(true);
    expect(repo.get("tiny-5")?.origin).toBe("generated");
  });

  test("the library is newest first, skips unpublished, pages with offset and limit, and counts all", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert(record("old", 1));
    repo.insert(record("hidden", 2, "unpublished"));
    repo.insert(record("new", 3));
    repo.insert(record("mid", 2));
    repo.insert(record("also-mid", 2));
    expect(library(repo)).toEqual({ ids: ["new", "also-mid", "mid", "old"], total: 4 });
    expect(library(repo, { limit: 2 })).toEqual({ ids: ["new", "also-mid"], total: 4 });
    expect(library(repo, { offset: 2, limit: 1 })).toEqual({ ids: ["mid"], total: 4 });
    expect(library(repo, { offset: 4 })).toEqual({ ids: [], total: 4 });
  });

  test("keeps a daily puzzle's release time and leaves it out of the library", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert(record("practice", 1));
    repo.insert({ ...record("daily", 2), releaseAt: 5000 });
    expect(repo.get("daily")?.releaseAt).toBe(5000);
    expect(repo.get("practice")?.releaseAt).toBeNull();
    expect(library(repo)).toEqual({ ids: ["practice"], total: 1 });
  });

  test("the size filter goes by the larger side, and the smallest range takes boards under 5", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    const sizes: [string, number, number][] = [
      ["1x1", 1, 1],
      ["3x7", 3, 7],
      ["8x1", 8, 1],
      ["15x15", 15, 15],
      ["16x2", 16, 2],
      ["4x30", 4, 30],
      ["31x1", 31, 1],
      ["100x100", 100, 100],
    ];
    sizes.forEach(([id, w, h], i) => {
      repo.insert(board(id, w, h, 100 - i));
    });
    expect(library(repo, { size: "5-7" }).ids).toEqual(["1x1", "3x7"]);
    expect(library(repo, { size: "8-15" }).ids).toEqual(["8x1", "15x15"]);
    expect(library(repo, { size: "16-30" }).ids).toEqual(["16x2", "4x30"]);
    expect(library(repo, { size: "31-100" })).toEqual({ ids: ["31x1", "100x100"], total: 2 });
    expect(library(repo).total).toBe(8);
  });

  test("filters by level and by source: built-in, generated or player-made", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert({ ...record("builtin", 4), builtin: true });
    repo.insert({ ...record("easy", 3), level: "easy" });
    repo.insert({ ...record("made", 2), origin: "submitted" });
    repo.insert({ ...record("made-easy", 1), origin: "submitted", level: "easy" });
    expect(library(repo, { source: "builtin" }).ids).toEqual(["builtin"]);
    expect(library(repo, { source: "generated" }).ids).toEqual(["easy"]);
    expect(library(repo, { source: "submitted" }).ids).toEqual(["made", "made-easy"]);
    expect(library(repo, { level: "easy" })).toEqual({ ids: ["easy", "made-easy"], total: 2 });
    expect(library(repo, { level: "easy", source: "submitted" }).ids).toEqual(["made-easy"]);
    expect(library(repo, { level: "medium" })).toEqual({ ids: [], total: 0 });
  });

  test("each entry has its creator's display name, or null without one", () => {
    const db = openDatabase(":memory:");
    for (const id of ["u1", "u2"]) {
      db.run(
        `INSERT INTO users (id, email, password_hash, created_at) VALUES ('${id}', '${id}@example.com', 'h', 0)`,
      );
    }
    db.run("INSERT INTO display_names (user_id, name, updated_at) VALUES ('u1', 'tsuru', 0)");
    const repo = new SqlitePuzzleRepository(db);
    repo.insert({ ...record("named", 3), origin: "submitted", creatorId: "u1" });
    repo.insert({ ...record("nameless", 2), origin: "submitted", creatorId: "u2" });
    repo.insert(record("generated", 1));
    const page = repo.listLibrary({ viewerId: null, offset: 0, limit: 10 });
    expect(page.items.map((e) => [e.record.id, e.creatorName])).toEqual([
      ["named", "tsuru"],
      ["nameless", null],
      ["generated", null],
    ]);
  });

  test("the viewer's own progress marks each entry and drives the status filter", () => {
    const db = openDatabase(":memory:");
    for (const id of ["u1", "u2"]) {
      db.run(
        `INSERT INTO users (id, email, password_hash, created_at) VALUES ('${id}', '${id}@example.com', 'h', 0)`,
      );
    }
    const repo = new SqlitePuzzleRepository(db);
    for (const [id, at] of [
      ["solved", 4],
      ["playing", 3],
      ["new", 2],
      ["others", 1],
    ] as const) {
      repo.insert(record(id, at));
    }
    const save = db.query(
      "INSERT INTO progress (user_id, puzzle_id, edges, elapsed_ms, solved, assisted, version, device, created_at, updated_at) VALUES ($user, $puzzle, '0', $ms, $solved, 0, 1, 'd', 0, 0)",
    );
    save.run({ user: "u1", puzzle: "solved", ms: 58_000, solved: 1 });
    save.run({ user: "u1", puzzle: "playing", ms: 220_000, solved: 0 });
    // Another player's progress counts for nothing here.
    save.run({ user: "u2", puzzle: "others", ms: 1, solved: 1 });
    const page = repo.listLibrary({ viewerId: "u1", offset: 0, limit: 10 });
    expect(page.items.map((e) => [e.record.id, e.progress])).toEqual([
      ["solved", { solved: true, elapsedMs: 58_000 }],
      ["playing", { solved: false, elapsedMs: 220_000 }],
      ["new", null],
      ["others", null],
    ]);
    const as = (status: LibraryQuery["status"]) => library(repo, { viewerId: "u1", status });
    expect(as("solved")).toEqual({ ids: ["solved"], total: 1 });
    expect(as("in-progress")).toEqual({ ids: ["playing"], total: 1 });
    expect(as("not-started")).toEqual({ ids: ["new", "others"], total: 2 });
    expect(library(repo, { viewerId: "u2", status: "solved" }).ids).toEqual(["others"]);
    // A guest sees no progress at all.
    const guest = repo.listLibrary({ viewerId: null, offset: 0, limit: 10 });
    expect(guest.items.every((e) => e.progress === null)).toBe(true);
  });

  test("findByClues finds the oldest puzzle with the same size and clues, published or not", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert(record("hidden", 1, "unpublished"));
    repo.insert(record("later", 2));
    expect(repo.findByClues(createPuzzle(2, 2, [2, 2, 2, -1]))?.id).toBe("hidden");
    expect(repo.findByClues(createPuzzle(2, 2, [2, 2, 2, 2]))).toBeNull();
    expect(repo.findByClues(createPuzzle(4, 1, [2, 2, 2, -1]))).toBeNull();
  });

  test("setStatus changes the status, and says whether the puzzle exists", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert(record("a", 1));
    expect(repo.setStatus("a", "unpublished")).toBe(true);
    expect(repo.get("a")?.status).toBe("unpublished");
    expect(library(repo)).toEqual({ ids: [], total: 0 });
    expect(repo.setStatus("nope", "unpublished")).toBe(false);
  });

  test("setBuiltinLevel changes a built-in puzzle's level only, and says whether it did", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert({ ...record("tiny", 1), builtin: true });
    repo.insert(record("generated", 1));
    expect(repo.setBuiltinLevel("tiny", "easy")).toBe(true);
    expect(repo.get("tiny")?.level).toBe("easy");
    expect(repo.get("tiny")?.puzzle.meta?.level).toBe("easy");
    // Once it matches, nothing changes.
    expect(repo.setBuiltinLevel("tiny", "easy")).toBe(false);
    expect(repo.setBuiltinLevel("generated", "easy")).toBe(false);
    expect(repo.get("generated")?.level).toBe("hard");
    expect(repo.setBuiltinLevel("nope", "easy")).toBe(false);
  });

  test("a submitted puzzle keeps its creator", () => {
    const db = openDatabase(":memory:");
    db.run(
      "INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@example.com', 'h', 0)",
    );
    const repo = new SqlitePuzzleRepository(db);
    repo.insert({ ...record("s", 1), origin: "submitted", creatorId: "u1" });
    expect(repo.get("s")).toMatchObject({ origin: "submitted", creatorId: "u1" });
    db.run("DELETE FROM users WHERE id = 'u1'");
    expect(repo.get("s")).toMatchObject({ status: "published", creatorId: null });
  });

  test("inserting an existing id keeps the first puzzle", () => {
    const repo = new SqlitePuzzleRepository(openDatabase(":memory:"));
    repo.insert(record("a", 1));
    repo.insert(record("a", 2));
    expect(repo.get("a")?.createdAt).toBe(1);
  });
});
