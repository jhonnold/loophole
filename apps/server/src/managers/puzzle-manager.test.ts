import { describe, expect, spyOn, test } from "bun:test";
import {
  BUILTIN_PUZZLES,
  createPuzzle,
  encodeEdges,
  parsePuzzle,
  puzzleLevel,
  serializePuzzle,
  verify,
} from "@loophole/core";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import type { GeneratedPuzzle } from "../domain.ts";
import { FakeClock, FakePuzzleRepository, sequentialIds } from "../test-support/fakes.ts";
import { BUILTINS_CREATED_AT, PuzzleManager } from "./puzzle-manager.ts";

const LIBRARY = { viewerId: null, offset: 0, limit: 100 } as const;

const GENERATED: GeneratedPuzzle = {
  puzzle: serializePuzzle(
    createPuzzle(2, 2, [2, 2, 2, 2], { seed: "s", meta: { generator: "1" } }),
  ),
  solution: "112211121121",
  steps: [{ rule: "clue-satisfied", changes: [{ edge: 0, state: 1 }], cells: [0], dots: [] }],
};

/** As the generator reports a puzzle made at easy (`meta.level`, docs/FORMAT.md). */
const EASY: GeneratedPuzzle = {
  ...GENERATED,
  puzzle: { ...GENERATED.puzzle, meta: { generator: "1", level: "easy" } },
};

function setup() {
  const puzzles = new FakePuzzleRepository();
  const blobs = new MemoryBlobStore();
  const clock = new FakeClock(5000);
  const manager = new PuzzleManager({ puzzles, blobs, clock });
  const ids = sequentialIds("p");
  const save = () => manager.saveGenerated(ids(), GENERATED);
  return { puzzles, blobs, clock, manager, save };
}

describe("PuzzleManager", () => {
  test("saveGenerated stores the solution and trace as blobs and the clues as a published row", async () => {
    const { puzzles, blobs, save } = setup();
    const id = await save();
    expect(id).toBe("p-1");
    const record = puzzles.get(id);
    expect(record).toMatchObject({
      origin: "generated",
      status: "published",
      level: "hard",
      createdAt: 5000,
      solutionKey: "puzzles/p-1/solution.txt",
      traceKey: "puzzles/p-1/trace.json",
    });
    expect(record && serializePuzzle(record.puzzle)).toEqual(GENERATED.puzzle);
    expect(blobs.blobs.get("puzzles/p-1/solution.txt")).toEqual({
      body: "112211121121",
      contentType: "text/plain",
    });
    expect(JSON.parse((await blobs.get("puzzles/p-1/trace.json")) ?? "")).toEqual({
      v: 1,
      steps: GENERATED.steps,
    });
  });

  test("saveGenerated stores the level the generator reported (FR-7)", async () => {
    const { puzzles, manager } = setup();
    await manager.saveGenerated("e-1", EASY);
    expect(puzzles.get("e-1")?.level).toBe("easy");
    expect(puzzles.get("e-1")?.puzzle.meta).toEqual({ generator: "1", level: "easy" });
  });

  test("saving the same id again keeps one puzzle", async () => {
    const { puzzles, clock, manager } = setup();
    await manager.saveGenerated("j-1", GENERATED);
    clock.advance(10);
    expect(await manager.saveGenerated("j-1", GENERATED)).toBe("j-1");
    expect(puzzles.records.size).toBe(1);
    expect(puzzles.get("j-1")?.createdAt).toBe(5000);
  });

  test("a failed blob write stores no row", async () => {
    const { puzzles, blobs, manager } = setup();
    blobs.put = async () => {
      throw new Error("bucket unavailable");
    };
    await expect(manager.saveGenerated("p-1", GENERATED)).rejects.toThrow("bucket unavailable");
    expect(puzzles.records.size).toBe(0);
  });

  test("get and listLibrary serve published puzzles only", async () => {
    const { puzzles, clock, manager, save } = setup();
    const a = await save();
    clock.advance(10);
    const b = await save();
    const hidden = puzzles.get(b);
    if (hidden === null) throw new Error("missing");
    puzzles.records.set("hidden", { ...hidden, id: "hidden", status: "unpublished" });
    expect(manager.get(a)?.id).toBe(a);
    expect(manager.get("hidden")).toBeNull();
    expect(manager.get("nope")).toBeNull();
    expect(manager.listLibrary(LIBRARY).items.map((e) => e.record.id)).toEqual([b, a]);
  });

  test("getSolution reads the solution blob back as edge states", async () => {
    const { manager, save } = setup();
    const id = await save();
    expect(Array.from((await manager.getSolution(id)) ?? [])).toEqual(
      Array.from("112211121121", Number),
    );
    expect(await manager.getSolution("nope")).toBeNull();
  });
});

describe("PuzzleManager for daily puzzles", () => {
  test("saveDaily keeps the seed and generator version out and hides the puzzle until release", async () => {
    const { puzzles, clock, manager } = setup();
    expect(await manager.saveDaily("d-1", GENERATED, 6000)).toBe("d-1");
    const stored = puzzles.get("d-1");
    expect(stored?.releaseAt).toBe(6000);
    expect(stored && serializePuzzle(stored.puzzle)).toEqual({
      v: 1,
      width: 2,
      height: 2,
      clues: "2222",
    });
    expect(manager.get("d-1")).toBeNull();
    expect(manager.getAny("d-1")?.id).toBe("d-1");
    clock.time = 6000;
    expect(manager.get("d-1")?.id).toBe("d-1");
    expect(manager.listLibrary(LIBRARY).total).toBe(0);
    expect(await manager.getSolution("d-1")).not.toBeNull();
  });

  test("saveDaily keeps the puzzle's level, in the record and in meta", async () => {
    const { puzzles, manager } = setup();
    await manager.saveDaily("d-2", EASY, 6000);
    const stored = puzzles.get("d-2");
    expect(stored?.level).toBe("easy");
    expect(stored && serializePuzzle(stored.puzzle)).toEqual({
      v: 1,
      width: 2,
      height: 2,
      clues: "2222",
      meta: { level: "easy" },
    });
  });
});

describe("PuzzleManager for submitted puzzles", () => {
  test("saveSubmitted stores a published puzzle with its creator", async () => {
    const { puzzles, blobs, manager } = setup();
    const puzzle = createPuzzle(2, 2, [2, 2, 2, 2]);
    expect(await manager.saveSubmitted("s-1", puzzle, "medium", "112211121121", [], "u1")).toBe(
      "s-1",
    );
    expect(puzzles.get("s-1")).toMatchObject({
      origin: "submitted",
      status: "published",
      level: "medium",
      creatorId: "u1",
    });
    expect(await blobs.get("puzzles/s-1/solution.txt")).toBe("112211121121");
  });

  test("a submitted puzzle has the level it was graded at, never the one its meta claims", async () => {
    const { puzzles, manager } = setup();
    const claims = createPuzzle(2, 2, [2, 2, 2, 2], { seed: "x", meta: { level: "easy" } });
    await manager.saveSubmitted("s-2", claims, "hard", "112211121121", [], "u1");
    const stored = puzzles.get("s-2");
    expect(stored?.level).toBe("hard");
    expect(stored && serializePuzzle(stored.puzzle)).toEqual({
      v: 1,
      width: 2,
      height: 2,
      clues: "2222",
    });
  });

  test("unpublish hides a puzzle from players but getAny and findByClues still see it", async () => {
    const { manager, save } = setup();
    const id = await save();
    expect(manager.unpublish(id)).toBe(true);
    expect(manager.get(id)).toBeNull();
    expect(manager.listLibrary(LIBRARY).total).toBe(0);
    expect(manager.getAny(id)?.status).toBe("unpublished");
    expect(manager.findByClues(createPuzzle(2, 2, [2, 2, 2, 2]))?.id).toBe(id);
    expect(manager.unpublish("nope")).toBe(false);
  });
});

describe("PuzzleManager for built-in puzzles", () => {
  test("seedBuiltins stores each built-in once, published, with its solution and a fixed time", async () => {
    const { puzzles, blobs, clock, manager } = setup();
    const ids = BUILTIN_PUZZLES.map((b) => b.id);
    expect(await manager.seedBuiltins(BUILTIN_PUZZLES)).toEqual(ids);
    BUILTIN_PUZZLES.forEach((b, i) => {
      expect(puzzles.get(b.id)).toMatchObject({
        origin: "generated",
        builtin: true,
        status: "published",
        level: puzzleLevel(parsePuzzle(b.wire)),
        traceKey: null,
        createdAt: BUILTINS_CREATED_AT - i,
        creatorId: null,
        releaseAt: null,
      });
    });
    const small = BUILTIN_PUZZLES[1];
    const solved = verify(manager.get(small.id)?.puzzle ?? createPuzzle(1, 1)).solutions[0];
    expect(await blobs.get(`puzzles/${small.id}/solution.txt`)).toBe(encodeEdges(solved));
    // Built-ins list smallest first among themselves.
    clock.advance(BUILTINS_CREATED_AT);
    const listed = manager.listLibrary({ ...LIBRARY, source: "builtin" });
    expect(listed.items.map((e) => e.record.id)).toEqual(ids);
    // A second start stores nothing and leaves the blob store alone.
    let puts = 0;
    const put = blobs.put.bind(blobs);
    blobs.put = (...args) => {
      puts++;
      return put(...args);
    };
    expect(await manager.seedBuiltins(BUILTIN_PUZZLES)).toEqual([]);
    expect(puts).toBe(0);
  });

  test("a built-in whose blob can't be stored is logged, skipped and stored on the next start", async () => {
    const { puzzles, blobs, manager } = setup();
    const errors = spyOn(console, "error").mockImplementation(() => {});
    const put = blobs.put.bind(blobs);
    blobs.put = async (key, ...rest) => {
      if (key.startsWith("puzzles/tiny-5/")) throw new Error("blob store down");
      return put(key, ...rest);
    };
    const stored = await manager.seedBuiltins(BUILTIN_PUZZLES);
    expect(stored).not.toContain("tiny-5");
    expect(stored).toHaveLength(BUILTIN_PUZZLES.length - 1);
    expect(puzzles.get("tiny-5")).toBeNull();
    expect(errors).toHaveBeenCalledTimes(1);
    errors.mockRestore();
    blobs.put = put;
    expect(await manager.seedBuiltins(BUILTIN_PUZZLES)).toEqual(["tiny-5"]);
  });

  test("seedBuiltins brings the level of built-ins stored before they were graded up to date", async () => {
    const { puzzles, blobs, manager } = setup();
    await manager.seedBuiltins(BUILTIN_PUZZLES);
    // As 26b stored them: every built-in hard.
    for (const b of BUILTIN_PUZZLES) {
      const record = puzzles.get(b.id);
      if (record !== null) puzzles.records.set(b.id, { ...record, level: "hard" });
    }
    let puts = 0;
    const put = blobs.put.bind(blobs);
    blobs.put = (...args) => {
      puts++;
      return put(...args);
    };
    expect(await manager.seedBuiltins(BUILTIN_PUZZLES)).toEqual([]);
    expect(puts).toBe(0);
    const levels = Object.fromEntries(BUILTIN_PUZZLES.map((b) => [b.id, puzzles.get(b.id)?.level]));
    expect(levels).toEqual({
      "tiny-5": "hard",
      "small-7": "hard",
      "medium-10": "hard",
      "large-20": "easy",
      "big-30": "easy",
      "huge-40": "easy",
      "giant-100": "easy",
    });
  });
});
