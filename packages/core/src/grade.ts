import { DEFAULT_LEVEL, LEVEL_SETTINGS, LEVELS, type Level, lookaheadBudget } from "./level.ts";
import type { Puzzle } from "./puzzle.ts";
import { type SolveOptions, solve } from "./solver.ts";

/** The `solve` options generation judges a `level` puzzle with `cells` cells by. */
export function levelSolveOptions(level: Level, cells: number): SolveOptions {
  const { minClueShare, cellsPerLookahead, ...ruleSet } = LEVEL_SETTINGS[level];
  return { ...ruleSet, maxLookahead: lookaheadBudget(level, cells) };
}

/**
 * Rates a puzzle that wasn't generated at a level: the easiest level whose rules solve it from an
 * empty board, and the default, hard, for every other puzzle, even one hard's own rules can't
 * finish. So hard is never tried, and with it no lookahead, which keeps this quick on any board.
 */
export function gradeLevel(puzzle: Puzzle): Level {
  const solves = (level: Level) =>
    solve(puzzle, { ...levelSolveOptions(level, puzzle.grid.cellCount), steps: false }).status ===
    "solved";
  return LEVELS.find((level) => level !== DEFAULT_LEVEL && solves(level)) ?? DEFAULT_LEVEL;
}
