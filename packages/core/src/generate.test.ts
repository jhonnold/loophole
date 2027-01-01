import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { analyzeBoard } from "./analyze.ts";
import { countSolutions } from "./bruteforce.ts";
import { encodeEdges, parsePuzzleJson, serializePuzzleJson } from "./format.ts";
import { GENERATOR_VERSION, type GenerateResult, generate } from "./generate.ts";
import { gradeLevel, levelSolveOptions } from "./grade.ts";
import { DEFAULT_LEVEL, LEVEL_SETTINGS, LEVELS, type Level, puzzleLevel } from "./level.ts";
import { LOOP_THRESHOLDS, type LoopThresholds, thresholdCount } from "./loop.ts";
import { deriveClues, NO_CLUE } from "./puzzle.ts";
import { harderSteps, scarceShare } from "./rate.ts";
import { hashSeed } from "./rng.ts";
import { solve } from "./solver.ts";
import { levelRuleIds } from "./test-support/levels.ts";
import { loopCoverage } from "./test-support/loops.ts";
import { verify } from "./verify.ts";

/** Everything FR-7 to FR-9 promise about one result, which says it is at `level`. */
function checkResult(
  r: GenerateResult,
  seed: string,
  thresholds = LOOP_THRESHOLDS,
  level: Level = puzzleLevel(r.puzzle),
) {
  const { puzzle, solution } = r;
  const { grid } = puzzle;
  expect(puzzle.seed).toBe(seed);
  expect(puzzle.meta).toEqual(
    level === DEFAULT_LEVEL
      ? { generator: GENERATOR_VERSION }
      : { generator: GENERATOR_VERSION, level },
  );
  expect(gradeLevel(puzzle)).toBe(level);
  // The solution is one loop meeting the thresholds, and every clue agrees with it.
  expect(analyzeBoard(puzzle, solution).solved).toBe(true);
  const { area, rows, cols } = loopCoverage(grid, solution);
  expect(area).toBeGreaterThanOrEqual(thresholdCount(thresholds.minCoverage, grid.cellCount));
  expect(rows).toBeGreaterThanOrEqual(thresholdCount(thresholds.minSpan, grid.height));
  expect(cols).toBeGreaterThanOrEqual(thresholdCount(thresholds.minSpan, grid.width));
  const derived = deriveClues(grid, solution);
  let clueCount = 0;
  for (let i = 0; i < grid.cellCount; i++) {
    if (puzzle.clues[i] === NO_CLUE) continue;
    clueCount++;
    expect(puzzle.clues[i]).toBe(derived[i]);
  }
  expect(r.stats.clueCount).toBe(clueCount);
  // The level's rules alone solve it from an empty board, so it is unique (PRD §9), and the
  // verifier agrees.
  expect(r.solve.status).toBe("solved");
  const allowed = levelRuleIds(level);
  expect(r.solve.steps.map((s) => s.rule).filter((rule) => !allowed.has(rule))).toEqual([]);
  expect(encodeEdges(r.solve.edges)).toBe(encodeEdges(solution));
  // No guessing, apart from the 1×1, where no other rule says the loop exists.
  if (grid.cellCount > 1) expect(r.solve.lookaheads).toBe(0);
  const v = verify(puzzle, { timeLimitMs: Number.POSITIVE_INFINITY });
  expect(v.status).toBe("unique");
  expect(encodeEdges(v.solutions[0])).toBe(encodeEdges(solution));
}

describe("generate: golden values (FR-10)", () => {
  // Frozen output for GENERATOR_VERSION "8". If one changes, the generator's output changed: bump
  // GENERATOR_VERSION and update these (docs/DECISIONS.md, WT3).
  const cases: [number, number, string, string][] = [
    [1, 1, ".", "1111"],
    [1, 2, ".3", "1211111"],
    [2, 2, "2.2.", "112211121121"],
    [
      5,
      5,
      "3.3.1.......22231212..3.3",
      "121222121112112122221212221121111122122221211211121211212111",
    ],
    [
      6,
      4,
      ".221...232.22.3......123",
      "1111112112112212112211121222211222221112112211122211122211",
    ],
    [
      7,
      7,
      ".22..2.321.........122.13.033..12.2212....322..1.",
      "2211211112122111211221121221212212112122221111121111111122121121122121122212221212211221111121122222211212222221",
    ],
    [
      10,
      10,
      "3.2..3..322313....122....2.232....122.213.32122122..2.......3.2.2.....3.222.2..2....2.0..2.1.22.2.1.",
      "1112212212112122112111212111122221111112121221111212212212221212222112122222122112122221221212212121111211211112212112112221211222211221222221112222222221211121222111212111121121211112221122111212122112112211212211211221",
    ],
  ];
  for (const [width, height, clues, solution] of cases) {
    test(`${width}x${height} seed "golden"`, () => {
      const r = generate({ width, height, seed: "golden" });
      const tiny = width * height === 2 ? "easy" : width * height === 4 ? "medium" : undefined;
      expect(serializePuzzleJson(r.puzzle)).toBe(
        JSON.stringify({
          v: 1,
          width,
          height,
          clues,
          seed: "golden",
          // Made as hard, but these two boards are too small to be.
          meta: { generator: GENERATOR_VERSION, ...(tiny && { level: tiny }) },
        }),
      );
      expect(encodeEdges(r.solution)).toBe(solution);
    });
  }

  // Larger boards go through more levels of nested blocks; a digest of the serialized puzzle and its
  // solution keeps the test short.
  test('20x20 seed "golden" (digest)', () => {
    const r = generate({ width: 20, height: 20, seed: "golden" });
    expect(hashSeed(serializePuzzleJson(r.puzzle) + encodeEdges(r.solution))).toEqual([
      3964603345, 419645821, 4012299178, 362917093,
    ]);
  });
});

describe("generate: properties", () => {
  test("small boards: unique, consistent, deterministic (FR-7 to FR-10)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 1, max: 10 }),
        fc.string({ minLength: 1, maxLength: 12 }),
        (width, height, seed) => {
          const r = generate({ width, height, seed });
          checkResult(r, seed);
          const again = generate({ width, height, seed });
          expect(serializePuzzleJson(again.puzzle)).toBe(serializePuzzleJson(r.puzzle));
          expect(encodeEdges(again.solution)).toBe(encodeEdges(r.solution));
        },
      ),
      { numRuns: 60 },
    );
  });

  test("every board up to 4×4 has exactly one solution by brute force", () => {
    for (let width = 1; width <= 4; width++) {
      for (let height = 1; height <= 4; height++) {
        const r = generate({ width, height, seed: "brute" });
        expect(countSolutions(r.puzzle)).toBe(1);
      }
    }
  });

  test("medium and thin boards verify unique", () => {
    for (const [width, height] of [
      [20, 20],
      [30, 15],
      [1, 100],
      [100, 2],
    ]) {
      const seed = `medium-${width}x${height}`;
      checkResult(generate({ width, height, seed }), seed);
    }
  });

  test("custom thresholds are respected", () => {
    const thresholds: LoopThresholds = { minCoverage: 0.6, minSpan: 1 };
    checkResult(
      generate({ width: 12, height: 12, seed: "strict", thresholds }),
      "strict",
      thresholds,
    );
  });

  test("no clue is there for nothing: below the level's share, every one is needed", () => {
    let checked = 0;
    for (let n = 0; n < 10; n++) {
      const { puzzle, stats } = generate({ width: 5, height: 5 + n, seed: `needed-${n}` });
      // Removal tests reach what solving from scratch does, so the safeguard has nothing to restore.
      expect(stats.restored).toBe(0);
      if (stats.clueCount === thresholdCount(LEVEL_SETTINGS.hard.minClueShare, 25 + 5 * n))
        continue;
      checked++;
      const options = { ...levelSolveOptions("hard"), lookahead: false };
      const clues = puzzle.clues.slice();
      const without = { grid: puzzle.grid, clues };
      for (let i = 0; i < clues.length; i++) {
        const k = clues[i];
        if (k === NO_CLUE) continue;
        clues[i] = NO_CLUE;
        expect(solve(without, options).status).not.toBe("solved");
        clues[i] = k;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("generate: levels", () => {
  // Frozen output for GENERATOR_VERSION "8" below the default level, as digests of the serialized
  // puzzle and its solution (the default level's goldens are above).
  test('10x10 seed "golden" at easy and medium (digests)', () => {
    const digest = (level: Level) => {
      const r = generate({ width: 10, height: 10, seed: "golden", level });
      return hashSeed(serializePuzzleJson(r.puzzle) + encodeEdges(r.solution));
    };
    expect(digest("easy")).toEqual([4083637694, 335940501, 584571890, 564448698]);
    expect(digest("medium")).toEqual([1764099645, 1954495177, 1192046682, 1181664758]);
  });

  test("small boards at every level: unique, rated as they say, deterministic", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.integer({ min: 1, max: 8 }),
        fc.string({ minLength: 1, maxLength: 12 }),
        fc.constantFrom(...LEVELS),
        (width, height, seed, level) => {
          const r = generate({ width, height, seed, level });
          checkResult(r, seed);
          // From 5×5 up there is always a puzzle of the level to find.
          if (width >= 5 && height >= 5) expect(puzzleLevel(r.puzzle)).toBe(level);
          const again = generate({ width, height, seed, level });
          expect(serializePuzzleJson(again.puzzle)).toBe(serializePuzzleJson(r.puzzle));
          expect(encodeEdges(again.solution)).toBe(encodeEdges(r.solution));
        },
      ),
      { numRuns: 40 },
    );
  });

  test("a puzzle plays like the book's at its level, clear of the next one", () => {
    let retried = 0;
    for (const size of [5, 10]) {
      for (let n = 0; n < 4; n++) {
        const make = (level: Level) =>
          generate({ width: size, height: size, seed: `plays-${n}`, level });
        expect(harderSteps(make("easy").puzzle)).toBe(0);
        const medium = make("medium");
        expect(harderSteps(medium.puzzle)).toBeWithin(0.9, 9.001);
        expect(scarceShare(medium.puzzle)).toBeLessThanOrEqual(0.8);
        const hard = make("hard");
        expect(harderSteps(hard.puzzle)).toBeGreaterThanOrEqual(13);
        expect(scarceShare(hard.puzzle)).toBeGreaterThanOrEqual(0.81);
        if (medium.stats.tries > 1) retried++;
      }
    }
    expect(retried).toBeGreaterThan(0);
  });

  test("medium boards at every level verify unique", () => {
    for (const level of LEVELS) {
      const seed = `levels-${level}`;
      checkResult(generate({ width: 20, height: 20, seed, level }), seed, LOOP_THRESHOLDS, level);
    }
  });

  test("each level keeps the book's share of clues (4 boards of 10×10)", () => {
    for (const level of LEVELS) {
      const share = LEVEL_SETTINGS[level].minClueShare;
      let clues = 0;
      for (let n = 0; n < 4; n++) {
        const { stats } = generate({ width: 10, height: 10, seed: `density-${n}`, level });
        expect(stats.restored).toBe(0);
        expect(stats.clueCount).toBeGreaterThanOrEqual(thresholdCount(share, 100));
        clues += stats.clueCount / 400;
      }
      expect(clues).toBeLessThanOrEqual(share + 0.03);
    }
  });

  test("the default level is hard, and its puzzles have no meta.level", () => {
    const plain = generate({ width: 8, height: 6, seed: "default-level" });
    const hard = generate({ width: 8, height: 6, seed: "default-level", level: "hard" });
    expect(plain.puzzle.meta).toEqual({ generator: GENERATOR_VERSION });
    expect(serializePuzzleJson(hard.puzzle)).toBe(serializePuzzleJson(plain.puzzle));
    expect(encodeEdges(hard.solution)).toBe(encodeEdges(plain.solution));
    expect(hard.solve).toEqual(plain.solve);
  });

  test("meta.level survives the wire format", () => {
    for (const level of LEVELS) {
      const { puzzle } = generate({ width: 6, height: 6, seed: "wire", level });
      const back = parsePuzzleJson(serializePuzzleJson(puzzle));
      expect(back.meta).toEqual(puzzle.meta);
      expect(puzzleLevel(back)).toBe(level);
    }
  });

  test("a board too small for a level's rules gets the next level up", () => {
    // A 1×1 needs lookahead (no rule says the loop exists); the 2×2 square, all 2s, needs a corner
    // rule. Each falls back to the next level, so it is the puzzle that level makes.
    const at = (width: number, height: number, level?: Level) =>
      generate({ width, height, seed: "golden", level });
    for (const level of ["easy", "medium"] as const) {
      expect(serializePuzzleJson(at(1, 1, level).puzzle)).toBe(
        serializePuzzleJson(at(1, 1).puzzle),
      );
    }
    const small = at(2, 2, "easy");
    expect(puzzleLevel(small.puzzle)).toBe("medium");
    expect(serializePuzzleJson(small.puzzle)).toBe(serializePuzzleJson(at(2, 2, "medium").puzzle));
  });
});

describe("generate: options", () => {
  test("rejects a bad size, seed, thresholds or level before doing any work", () => {
    const bad: Parameters<typeof generate>[0][] = [
      { width: 0, height: 5, seed: "s" },
      { width: 5, height: 101, seed: "s" },
      { width: 5, height: 5, seed: "" },
      { width: 5, height: 5, seed: "x".repeat(129) },
      { width: 5, height: 5, seed: "s", thresholds: { minCoverage: 1.5, minSpan: 0.8 } },
      { width: 5, height: 5, seed: "s", thresholds: { minCoverage: 0.4, minSpan: Number.NaN } },
      { width: 5, height: 5, seed: "s", thresholds: { minCoverage: 0.4 } as LoopThresholds },
      { width: 5, height: 5, seed: "s", level: "expert" as Level },
    ];
    for (const options of bad) {
      let calls = 0;
      expect(() => generate({ ...options, onProgress: () => calls++ })).toThrow(RangeError);
      expect(calls).toBe(0);
    }
  });

  test("reports rising progress from 0 to 1, over every try, without changing the result", () => {
    for (const level of LEVELS) {
      const options = { width: 8, height: 6, seed: "progress", level };
      const seen: number[] = [];
      const r = generate({ ...options, onProgress: (share) => seen.push(share) });
      expect(seen.length).toBeGreaterThanOrEqual(r.stats.checks * Math.min(r.stats.tries, 1));
      expect(seen[0]).toBeGreaterThan(0);
      for (let n = 1; n < seen.length; n++) expect(seen[n]).toBeGreaterThan(seen[n - 1]);
      expect(seen.at(-1)).toBeLessThanOrEqual(1);
      expect(serializePuzzleJson(generate(options).puzzle)).toBe(serializePuzzleJson(r.puzzle));
    }
  });

  test("an error thrown from onProgress stops generation", () => {
    let calls = 0;
    const onProgress = () => {
      if (++calls === 3) throw new Error("cancelled");
    };
    expect(() => generate({ width: 10, height: 10, seed: "stop", onProgress })).toThrow(
      "cancelled",
    );
    expect(calls).toBe(3);
  });
});
