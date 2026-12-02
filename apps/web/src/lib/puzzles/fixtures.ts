import { BUILTIN_PUZZLES, findHint, type PuzzleWireV1, parsePuzzle } from "@loophole/core";
import { puzzleSolution } from "../game/hint.ts";
import type { PuzzleEntry, PuzzleSource, PuzzleSummary } from "./source.ts";

export interface FixtureRecord {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly wire: PuzzleWireV1;
}

/** The built-in puzzles, which live in the core package (`BUILTIN_PUZZLES`), as practice puzzles. */
export const FIXTURES: readonly FixtureRecord[] = BUILTIN_PUZZLES.map((b) => ({
  ...b,
  subtitle: "Practice · 練習",
}));

/** Whether `id` is a built-in puzzle. Their progress stays on the device. */
export function isBuiltIn(id: string): boolean {
  return FIXTURES.some((f) => f.id === id);
}

function summary(f: FixtureRecord): PuzzleSummary {
  return {
    id: f.id,
    name: f.name,
    subtitle: f.subtitle,
    width: f.wire.width,
    height: f.wire.height,
  };
}

// Solutions worked out on the first hint for each built-in puzzle; the app ships none.
const solutions = new Map<string, Uint8Array>();

export const fixtureSource: PuzzleSource = {
  async list() {
    return FIXTURES.map(summary);
  },
  async get(id) {
    const f = FIXTURES.find((x) => x.id === id);
    if (f === undefined) return null;
    const entry: PuzzleEntry = { ...summary(f), puzzle: parsePuzzle(f.wire) };
    return entry;
  },
  async hint(id, puzzle, edges) {
    let solution = solutions.get(id);
    if (solution === undefined) {
      solution = puzzleSolution(puzzle);
      solutions.set(id, solution);
    }
    return findHint(puzzle, solution, edges);
  },
};
