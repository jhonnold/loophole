import { EdgeState, NO_CLUE, NONE, type Puzzle } from "@loophole/core";
import type { EdgeChange } from "./board.ts";

export interface CrossOptions {
  /** Cross a clue's other sides once it has all its lines. */
  readonly crossClues: boolean;
  /** Cross a dot's other edges once two lines meet there. */
  readonly crossDots: boolean;
}

/**
 * The crosses the play settings add to a move (FR-33). Only edges the move set to a line count:
 * at each of their dots that now has exactly two lines, and each clue beside them whose lines now
 * equal it, every empty edge is crossed. `edges` is the board after the move. Edges the move set
 * itself, and marks already on the board, are never changed. Crosses add no lines, so the result
 * never calls for more crosses.
 */
export function autoCrosses(
  puzzle: Puzzle,
  edges: Uint8Array,
  changes: readonly EdgeChange[],
  options: CrossOptions,
): EdgeChange[] {
  const { grid, clues } = puzzle;
  const touched = new Set(changes.map(([edge]) => edge));
  const out = new Set<number>();
  const crossEmpty = (list: Int32Array, from: number) => {
    for (let k = from; k < from + 4; k++) {
      const e = list[k];
      if (e !== NONE && edges[e] === EdgeState.Unknown && !touched.has(e)) out.add(e);
    }
  };
  const linesIn = (list: Int32Array, from: number) => linesAround(edges, list, from);
  for (const [edge, state] of changes) {
    if (state !== EdgeState.Line || edges[edge] !== EdgeState.Line) continue;
    for (let side = 0; side < 2; side++) {
      if (options.crossDots) {
        const dot = grid.edgeDots[edge * 2 + side];
        if (linesIn(grid.dotEdges, dot * 4) === 2) crossEmpty(grid.dotEdges, dot * 4);
      }
      if (options.crossClues) {
        const cell = grid.edgeCells[edge * 2 + side];
        if (
          cell !== NONE &&
          clues[cell] !== NO_CLUE &&
          linesIn(grid.cellEdges, cell * 4) === clues[cell]
        ) {
          crossEmpty(grid.cellEdges, cell * 4);
        }
      }
    }
  }
  return [...out].map((e) => [e, EdgeState.Cross] as const);
}

/** Lines among the 4 edges `list[from..from+4)` (a cell's sides or a dot's edges). */
function linesAround(edges: Uint8Array, list: Int32Array, from: number): number {
  let n = 0;
  for (let k = from; k < from + 4; k++)
    if (list[k] !== NONE && edges[list[k]] === EdgeState.Line) n++;
  return n;
}

/**
 * Whether a setting still forces a cross on `edge`: one of its dots has two lines, or a clue
 * beside it has all its lines.
 */
function forced(puzzle: Puzzle, edges: Uint8Array, edge: number, options: CrossOptions): boolean {
  const { grid, clues } = puzzle;
  for (let side = 0; side < 2; side++) {
    const dot = grid.edgeDots[edge * 2 + side];
    if (options.crossDots && linesAround(edges, grid.dotEdges, dot * 4) === 2) return true;
    const cell = grid.edgeCells[edge * 2 + side];
    if (
      options.crossClues &&
      cell !== NONE &&
      clues[cell] !== NO_CLUE &&
      linesAround(edges, grid.cellEdges, cell * 4) === clues[cell]
    ) {
      return true;
    }
  }
  return false;
}

/**
 * A player's move with the settings' crosses (FR-33). `crossed` holds the crosses the settings
 * placed earlier; one that is still a cross, which the move doesn't set itself and which no rule
 * forces any more (its line was taken back, as the tap cycle line → cross does), is cleared. Then
 * the move's new lines add their crosses (`autoCrosses`). Returns the whole move and the crosses
 * the settings own after it.
 */
export function assist(
  puzzle: Puzzle,
  edges: Uint8Array,
  changes: readonly EdgeChange[],
  crossed: ReadonlySet<number>,
  options: CrossOptions,
): { changes: EdgeChange[]; crossed: Set<number> } {
  const touched = new Set(changes.map(([edge]) => edge));
  let after = withChanges(edges, changes);
  const cleared: EdgeChange[] = [];
  const kept = new Set<number>();
  for (const e of crossed) {
    if (touched.has(e) || after[e] !== EdgeState.Cross) continue;
    if (forced(puzzle, after, e, options)) kept.add(e);
    else cleared.push([e, EdgeState.Unknown]);
  }
  after = withChanges(after, cleared);
  const added = autoCrosses(puzzle, after, changes, options);
  for (const [e] of added) kept.add(e);
  return { changes: [...changes, ...cleared, ...added], crossed: kept };
}

/** `edges` with `changes` applied, in a new array. */
export function withChanges(edges: Uint8Array, changes: readonly EdgeChange[]): Uint8Array {
  const out = edges.slice();
  for (const [edge, state] of changes) out[edge] = state;
  return out;
}
