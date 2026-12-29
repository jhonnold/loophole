import { describe, expect, test } from "bun:test";
import { generate } from "./generate.ts";
import { gradeLevel, levelSolveOptions } from "./grade.ts";
import { LEVELS, puzzleLevel } from "./level.ts";
import { createPuzzle } from "./puzzle.ts";
import { solve } from "./solver.ts";

describe("gradeLevel", () => {
  test("a generated puzzle is rated no harder than the level it was made at", () => {
    for (const level of LEVELS) {
      for (let i = 0; i < 10; i++) {
        const { puzzle } = generate({ width: 8, height: 8, seed: `grade-${level}-${i}`, level });
        const graded = LEVELS.indexOf(gradeLevel(puzzle));
        expect(graded).toBeLessThanOrEqual(LEVELS.indexOf(puzzleLevel(puzzle)));
      }
    }
  });

  test("the rated level solves the puzzle and no easier one does", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const { puzzle } = generate({
        width: 7,
        height: 7,
        seed: `easiest-${i}`,
        level: LEVELS[i % 3],
      });
      const graded = gradeLevel(puzzle);
      seen.add(graded);
      const solvedBy = LEVELS.filter(
        (l) => solve(puzzle, levelSolveOptions(l, puzzle.grid.cellCount)).status === "solved",
      );
      expect(graded).toBe(solvedBy[0]);
    }
    expect([...seen].sort()).toEqual(["easy", "hard", "medium"]);
  });

  test("the level a puzzle claims for itself doesn't count", () => {
    const clues = [2, 2, 2, 2];
    expect(gradeLevel(createPuzzle(2, 2, clues, { meta: { level: "hard" } }))).toBe(
      gradeLevel(createPuzzle(2, 2, clues)),
    );
  });

  test("a puzzle no level's rules solve is hard", () => {
    expect(gradeLevel(createPuzzle(5, 5))).toBe("hard");
  });
});
