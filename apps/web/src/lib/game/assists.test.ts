import { describe, expect, test } from "bun:test";
import { createPuzzle, EdgeState, hEdgeIndex, NO_CLUE, vEdgeIndex } from "@loophole/core";
import fc from "fast-check";
import { autoCrosses, withChanges } from "./assists.ts";
import type { EdgeChange } from "./board.ts";

const { Unknown, Line, Cross } = EdgeState;
const BOTH = { crossClues: true, crossDots: true };
const DOTS = { crossClues: false, crossDots: true };
const CLUES = { crossClues: true, crossDots: false };

/** The crosses for `changes` on `edges` (the board before the move), sorted. */
function crosses(
  puzzle: ReturnType<typeof createPuzzle>,
  before: Uint8Array,
  changes: EdgeChange[],
  options = BOTH,
): number[] {
  const result = autoCrosses(puzzle, withChanges(before, changes), changes, options);
  for (const [, state] of result) expect(state).toBe(Cross);
  return result.map(([e]) => e).sort((a, b) => a - b);
}

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

describe("cross full dots", () => {
  const puzzle = createPuzzle(3, 3);
  const g = puzzle.grid;
  const left = hEdgeIndex(g, 1, 0);
  const right = hEdgeIndex(g, 1, 1);
  const up = vEdgeIndex(g, 0, 1);
  const down = vEdgeIndex(g, 1, 1);

  test("crosses a dot's empty edges once its second line arrives", () => {
    const before = withChanges(new Uint8Array(g.edgeCount), [[left, Line]]);
    expect(crosses(puzzle, before, [[right, Line]], DOTS)).toEqual(sorted([up, down]));
  });

  test("leaves a dot with one line, or three, alone", () => {
    expect(crosses(puzzle, new Uint8Array(g.edgeCount), [[right, Line]], DOTS)).toEqual([]);
    const before = withChanges(new Uint8Array(g.edgeCount), [
      [left, Line],
      [up, Line],
    ]);
    expect(crosses(puzzle, before, [[right, Line]], DOTS)).toEqual([]);
  });

  test("never changes a mark on the board or one the move sets", () => {
    const before = withChanges(new Uint8Array(g.edgeCount), [
      [left, Line],
      [up, Cross],
      [down, Cross],
    ]);
    expect(
      crosses(
        puzzle,
        before,
        [
          [right, Line],
          [down, Unknown],
        ],
        DOTS,
      ),
    ).toEqual([]);
  });

  test("a cross, an erase or a setting that is off adds nothing", () => {
    const before = withChanges(new Uint8Array(g.edgeCount), [
      [left, Line],
      [right, Line],
      [up, Line],
    ]);
    // Erasing `up` leaves two lines at the dot, but only new lines count.
    expect(crosses(puzzle, before, [[up, Unknown]], DOTS)).toEqual([]);
    expect(crosses(puzzle, before, [[up, Cross]], DOTS)).toEqual([]);
    const two = withChanges(new Uint8Array(g.edgeCount), [[left, Line]]);
    expect(crosses(puzzle, two, [[right, Line]], CLUES)).toEqual([]);
  });
});

describe("cross finished clues", () => {
  // 2×2: a 1 top left, a 2 top right.
  const puzzle = createPuzzle(2, 2, [1, 2, NO_CLUE, NO_CLUE]);
  const g = puzzle.grid;
  const side = (cell: number, k: number) => g.cellEdges[cell * 4 + k];

  test("crosses a clue's other sides once it has all its lines", () => {
    const top = side(0, 0);
    expect(crosses(puzzle, new Uint8Array(g.edgeCount), [[top, Line]], CLUES)).toEqual(
      sorted([side(0, 1), side(0, 2), side(0, 3)]),
    );
  });

  test("waits for every line, and leaves an overfull clue alone", () => {
    const empty = new Uint8Array(g.edgeCount);
    // The 2's top: one line of two.
    expect(crosses(puzzle, empty, [[side(1, 0), Line]], CLUES)).toEqual([]);
    // Its top and right: done, so its bottom and left are crossed.
    expect(
      crosses(
        puzzle,
        empty,
        [
          [side(1, 0), Line],
          [side(1, 1), Line],
        ],
        CLUES,
      ),
    ).toEqual(sorted([side(1, 2), side(1, 3)]));
    const two = withChanges(empty, [[side(0, 0), Line]]);
    expect(crosses(puzzle, two, [[side(0, 2), Line]], CLUES)).toEqual([]);
  });

  test("a 0 is never crossed for the player", () => {
    const zero = createPuzzle(1, 1, [0]);
    expect(crosses(zero, new Uint8Array(zero.grid.edgeCount), [[0, Line]])).toEqual([]);
    expect(crosses(zero, new Uint8Array(zero.grid.edgeCount), [[0, Cross]])).toEqual([]);
  });
});

test("crosses never call for more crosses", () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: -1, max: 3 }), { minLength: 16, maxLength: 16 }),
      fc.uint8Array({ min: 0, max: 2, minLength: 40, maxLength: 40 }),
      fc.array(fc.integer({ min: 0, max: 39 }), { minLength: 1, maxLength: 6 }),
      (clues, board, lines) => {
        const puzzle = createPuzzle(4, 4, clues);
        const changes: EdgeChange[] = lines.map((e) => [e, Line]);
        const after = withChanges(board, changes);
        const first = autoCrosses(puzzle, after, changes, BOTH);
        const again = autoCrosses(puzzle, withChanges(after, first), [...changes, ...first], BOTH);
        expect(again).toEqual([]);
      },
    ),
  );
});
