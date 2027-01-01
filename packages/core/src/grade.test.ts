import { describe, expect, test } from "bun:test";
import { generate } from "./generate.ts";
import { gradeLevel, HARD_FROM, levelSolveOptions } from "./grade.ts";
import { LEVELS, type Level, puzzleLevel } from "./level.ts";
import { createPuzzle } from "./puzzle.ts";
import { harderSteps } from "./rate.ts";
import { solve } from "./solver.ts";

describe("gradeLevel", () => {
  test("a generated puzzle is rated at the level it was made at", () => {
    for (const level of LEVELS) {
      for (let i = 0; i < 10; i++) {
        const { puzzle } = generate({ width: 8, height: 8, seed: `grade-${level}-${i}`, level });
        expect([level, gradeLevel(puzzle)]).toEqual([level, puzzleLevel(puzzle)]);
      }
    }
  });

  test("the rules decide easy, and the harder steps tell medium from hard", () => {
    // What each level's rules and clue share make before any is turned down for playing like another
    // level: the first try of a seed is kept only when it fits, so take clues away from easy ones.
    const seen: Record<Level, number> = { easy: 0, medium: 0, hard: 0 };
    let hardByCount = 0;
    for (let i = 0; i < 20; i++) {
      const { puzzle } = generate({
        width: 7,
        height: 7,
        seed: `rules-${i}`,
        level: LEVELS[i % 2],
      });
      for (let cell = 0; cell < 49; cell += 7) {
        const clues = [...puzzle.clues];
        clues[cell] = clues[cell + 3] = clues[cell + 5] = -1;
        const p = createPuzzle(7, 7, clues);
        const solves = (l: Level) => solve(p, levelSolveOptions(l)).status === "solved";
        const graded = gradeLevel(p);
        seen[graded]++;
        if (solves("easy")) expect(graded).toBe("easy");
        else if (!solves("medium")) expect(graded).toBe("hard");
        else {
          expect(graded).toBe(harderSteps(p) < HARD_FROM ? "medium" : "hard");
          if (graded === "hard") hardByCount++;
        }
      }
    }
    for (const level of LEVELS) expect([level, seen[level] > 0]).toEqual([level, true]);
    expect(hardByCount).toBeGreaterThan(0);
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
