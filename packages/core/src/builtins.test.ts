import { describe, expect, test } from "bun:test";
import { BUILTIN_PUZZLES } from "./builtins.ts";
import { parsePuzzle } from "./format.ts";
import { DEFAULT_LEVEL, LEVELS, puzzleLevel } from "./level.ts";
import { solve } from "./solver.ts";
import { levelSolveOptions } from "./test-support/levels.ts";
import { verify } from "./verify.ts";

describe("built-in puzzles", () => {
  test("ids are unique and fit the server's id rule (1 to 64 characters)", () => {
    const ids = BUILTIN_PUZZLES.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.length).toBeWithin(1, 65);
  });

  test("each has exactly one solution", () => {
    for (const b of BUILTIN_PUZZLES) {
      const status = verify(parsePuzzle(b.wire), { maxNodes: 100_000 }).status;
      expect([b.id, status]).toEqual([b.id, "unique"]);
    }
  });

  // A built-in puzzle's level is graded as generation judges a level: the easiest one whose rules,
  // lookahead within its budget, solve it from an empty board. One that no level solves (small-7
  // and medium-10 need more try-and-see than hard's budget) is hard, the default.
  test("each stores the easiest level that solves it", () => {
    for (const b of BUILTIN_PUZZLES) {
      const puzzle = parsePuzzle(b.wire);
      const graded =
        LEVELS.find(
          (level) =>
            solve(puzzle, { ...levelSolveOptions(level, puzzle.grid.cellCount), steps: false })
              .status === "solved",
        ) ?? DEFAULT_LEVEL;
      expect([b.id, puzzleLevel(puzzle)]).toEqual([b.id, graded]);
    }
  });
});
