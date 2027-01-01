import { LEVEL_SETTINGS, type Level } from "./level.ts";
import type { Puzzle } from "./puzzle.ts";
import { harderSteps } from "./rate.ts";
import { type SolveOptions, solve } from "./solver.ts";

/** The `solve` options of `level`'s rules: what its puzzles are solved with, and its hints. */
export function levelSolveOptions(level: Level): SolveOptions {
  const { minClueShare, ...ruleSet } = LEVEL_SETTINGS[level];
  return ruleSet;
}

/**
 * From this many harder steps per 100 lines (`harderSteps`) a puzzle is hard. Halfway between the
 * book's hardest medium (8.8) and its easiest hard one (13.2).
 */
export const HARD_FROM = 11;

/**
 * Boards with more cells than this are rated by their rules alone, since counting harder steps
 * takes too long on them. As big as the boards players can ask for (PRD FR-7).
 */
export const MAX_RATED_CELLS = 720;

/**
 * How hard a puzzle is (PRD FR-29): easy when the easy rules solve it from an empty board, medium
 * when the medium rules do and it takes few harder steps (`HARD_FROM`), and hard otherwise, so also
 * when no level's rules can finish it.
 */
export function gradeLevel(puzzle: Puzzle): Level {
  const solves = (level: Level) =>
    solve(puzzle, { ...levelSolveOptions(level), steps: false }).status === "solved";
  if (solves("easy")) return "easy";
  if (!solves("medium")) return "hard";
  if (puzzle.grid.cellCount > MAX_RATED_CELLS) return "medium";
  return harderSteps(puzzle, HARD_FROM) < HARD_FROM ? "medium" : "hard";
}
