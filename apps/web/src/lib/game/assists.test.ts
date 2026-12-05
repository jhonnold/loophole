import { describe, expect, test } from "bun:test";
import { createPuzzle, EdgeState, hEdgeIndex, NO_CLUE, vEdgeIndex } from "@loophole/core";
import fc from "fast-check";
import { assist, autoCrosses, withChanges } from "./assists.ts";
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

describe("assist: crosses go again once nothing forces them", () => {
  // A player's moves, one after another, through `assist`; returns the board and the owned crosses.
  function play(puzzle: ReturnType<typeof createPuzzle>, moves: EdgeChange[][], options = BOTH) {
    let edges: Uint8Array = new Uint8Array(puzzle.grid.edgeCount);
    let crossed = new Set<number>();
    for (const changes of moves) {
      const move = assist(puzzle, edges, changes, crossed, options);
      edges = withChanges(edges, move.changes);
      crossed = move.crossed;
    }
    return { edges, crossed };
  }
  const crossesOn = (edges: Uint8Array) =>
    [...edges.keys()].filter((e) => edges[e] === Cross).sort((a, b) => a - b);

  test("tapping a 1's side through line to cross leaves just that cross", () => {
    const puzzle = createPuzzle(2, 2, [1, NO_CLUE, NO_CLUE, NO_CLUE]);
    const top = puzzle.grid.cellEdges[0];
    const { edges, crossed } = play(puzzle, [[[top, Line]], [[top, Cross]]], CLUES);
    expect(crossesOn(edges)).toEqual([top]);
    expect(crossed.size).toBe(0);
  });

  test("tapping a dot's second edge through line to cross leaves just that cross", () => {
    const puzzle = createPuzzle(3, 3);
    const g = puzzle.grid;
    const [left, right] = [hEdgeIndex(g, 1, 0), hEdgeIndex(g, 1, 1)];
    const { edges } = play(puzzle, [[[left, Line]], [[right, Line]], [[right, Cross]]], DOTS);
    expect(crossesOn(edges)).toEqual([right]);
    expect(edges[left]).toBe(Line);
  });

  test("it still works after moves elsewhere, and undoes in the same move", () => {
    const puzzle = createPuzzle(3, 3, [
      1,
      NO_CLUE,
      NO_CLUE,
      NO_CLUE,
      NO_CLUE,
      NO_CLUE,
      NO_CLUE,
      NO_CLUE,
      NO_CLUE,
    ]);
    const g = puzzle.grid;
    const top = g.cellEdges[0];
    const far = hEdgeIndex(g, 3, 2);
    const before = play(puzzle, [[[top, Line]], [[far, Line]]], CLUES);
    expect(crossesOn(before.edges)).toHaveLength(3);
    const move = assist(puzzle, before.edges, [[top, Unknown]], before.crossed, CLUES);
    expect(move.changes).toHaveLength(4);
    expect(crossesOn(withChanges(before.edges, move.changes))).toEqual([]);
  });

  test("a cross another rule still forces stays", () => {
    // A 1 top left. Its right side, v(0, 1), is also an edge of dot (1, 1).
    const puzzle = createPuzzle(3, 3, [1, -1, -1, -1, -1, -1, -1, -1, -1]);
    const g = puzzle.grid;
    const top = hEdgeIndex(g, 0, 0);
    const left = vEdgeIndex(g, 0, 0);
    const right = vEdgeIndex(g, 0, 1);
    // Dot (1, 1) gets two lines (crossing `right`), then the 1 gets its line (crossing `left`).
    const { edges, crossed } = play(puzzle, [
      [[hEdgeIndex(g, 1, 1), Line]],
      [[vEdgeIndex(g, 1, 1), Line]],
      [[top, Line]],
    ]);
    expect(edges[left]).toBe(Cross);
    expect(edges[right]).toBe(Cross);
    // The 1's line goes: only the dot still forces `right`.
    const after = withChanges(edges, assist(puzzle, edges, [[top, Cross]], crossed, BOTH).changes);
    expect(after[left]).toBe(Unknown);
    expect(after[right]).toBe(Cross);
  });

  test("a cross the player changes is theirs", () => {
    const puzzle = createPuzzle(2, 2, [1, NO_CLUE, NO_CLUE, NO_CLUE]);
    const [top, right] = [puzzle.grid.cellEdges[0], puzzle.grid.cellEdges[1]];
    const { edges, crossed } = play(
      puzzle,
      [[[top, Line]], [[right, Unknown]], [[right, Cross]]],
      CLUES,
    );
    expect(crossed.has(right)).toBe(false);
    const move = assist(puzzle, edges, [[top, Cross]], crossed, CLUES);
    expect(withChanges(edges, move.changes)[right]).toBe(Cross);
  });

  test("every owned cross is a cross some rule forces", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1, max: 3 }), { minLength: 16, maxLength: 16 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 39 }), fc.constantFrom(Unknown, Line, Cross)), {
          minLength: 1,
          maxLength: 30,
        }),
        (clues, taps) => {
          const puzzle = createPuzzle(4, 4, clues);
          const { edges, crossed } = play(
            puzzle,
            taps.map((t) => [t as EdgeChange]),
          );
          for (const e of crossed) {
            expect(edges[e]).toBe(Cross);
            const again = assist(puzzle, edges, [], crossed, BOTH);
            expect(again.changes).toEqual([]);
          }
        },
      ),
    );
  });
});
