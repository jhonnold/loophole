import { describe, expect, test } from "bun:test";
import { generate } from "./generate.ts";
import { EdgeState } from "./grid.ts";
import { levelSolveOptions } from "./level.ts";
import { createPuzzle } from "./puzzle.ts";
import { harderSteps, scarceShare } from "./rate.ts";
import { solve } from "./solver.ts";

const EASY = levelSolveOptions("easy");

describe("harderSteps", () => {
  test("0 exactly when the easy rules solve the puzzle, a whole number of steps otherwise", () => {
    for (let i = 0; i < 20; i++) {
      const level = i % 2 === 0 ? "easy" : "medium";
      const { puzzle, solution } = generate({ width: 7, height: 7, seed: `steps-${i}`, level });
      const lines = solution.filter((s) => s === EdgeState.Line).length;
      const steps = (harderSteps(puzzle) * lines) / 100;
      expect(steps).toBeCloseTo(Math.round(steps), 9);
      expect(steps === 0).toBe(solve(puzzle, EASY).status === "solved");
    }
  });

  test("one harder step counts once, however much of the board it opens up", () => {
    // A 5×5 medium takes one or two. Find one where the easy rules stop early and one step is enough.
    let found = 0;
    for (let i = 0; i < 60; i++) {
      const { puzzle, solution } = generate({
        width: 5,
        height: 5,
        seed: `once-${i}`,
        level: "medium",
      });
      const open = solve(puzzle, EASY).edges.filter((s) => s === EdgeState.Unknown).length;
      const lines = solution.filter((s) => s === EdgeState.Line).length;
      if (open < puzzle.grid.edgeCount / 2 || harderSteps(puzzle) > 100 / lines) continue;
      expect(harderSteps(puzzle)).toBe(100 / lines);
      found++;
    }
    expect(found).toBeGreaterThan(0);
  });

  test("stops counting at `most`, and agrees below it", () => {
    for (let i = 0; i < 10; i++) {
      const { puzzle } = generate({ width: 7, height: 7, seed: `most-${i}`, level: "hard" });
      const all = harderSteps(puzzle);
      const some = harderSteps(puzzle, 11);
      expect(some).toBeGreaterThanOrEqual(11);
      expect(some).toBeLessThanOrEqual(all);
      expect(harderSteps(puzzle, all + 1)).toBe(all);
    }
  });

  test("infinite when the rules can't solve the puzzle", () => {
    expect(harderSteps(createPuzzle(5, 5))).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("scarceShare", () => {
  test("the share of moments with at most two lines to find", () => {
    // Two 3s side by side give four lines at once, and then the last two.
    expect(scarceShare(createPuzzle(1, 2, [3, 3]))).toBe(0.5);
    for (const level of ["easy", "medium", "hard"] as const) {
      const { puzzle } = generate({ width: 6, height: 6, seed: "scarce", level });
      expect(scarceShare(puzzle)).toBeWithin(0, 1.0001);
    }
  });
});
