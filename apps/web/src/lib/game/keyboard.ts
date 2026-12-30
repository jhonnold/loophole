import {
  type CellShade,
  cellCoords,
  cellIndex,
  type EdgeState,
  edgeCoords,
  type Grid,
  hEdgeIndex,
  NO_CLUE,
  NONE,
  vEdgeIndex,
} from "@loophole/core";

export type Direction = "up" | "down" | "left" | "right";

export type Command =
  | { readonly type: "move"; readonly direction: Direction }
  | {
      readonly type:
        | "cycle"
        | "cross"
        | "erase"
        | "undo"
        | "redo"
        | "pause"
        | "hint"
        | "close"
        | "shade"
        | "check";
    };

/**
 * Moves the keyboard edge cursor. Think of the edges as rows that alternate between horizontal and
 * vertical: left and right move along the current row; up and down step to the next row, keeping to
 * the left side of the column. From the top edge of a cell, down goes to the cell's left side, then
 * to its bottom edge. The cursor stops at the board's sides.
 */
export function moveCursor(grid: Grid, edge: number, direction: Direction): number {
  const W = grid.width;
  const H = grid.height;
  const { horizontal, row, col } = edgeCoords(grid, edge);
  if (horizontal) {
    switch (direction) {
      case "left":
        return col > 0 ? hEdgeIndex(grid, row, col - 1) : edge;
      case "right":
        return col < W - 1 ? hEdgeIndex(grid, row, col + 1) : edge;
      case "up":
        return row > 0 ? vEdgeIndex(grid, row - 1, col) : edge;
      case "down":
        return row < H ? vEdgeIndex(grid, row, col) : edge;
    }
  }
  switch (direction) {
    case "left":
      return col > 0 ? vEdgeIndex(grid, row, col - 1) : edge;
    case "right":
      return col < W ? vEdgeIndex(grid, row, col + 1) : edge;
    case "up":
      return hEdgeIndex(grid, row, Math.min(col, W - 1));
    case "down":
      return hEdgeIndex(grid, row + 1, Math.min(col, W - 1));
  }
}

/** Moves the cell cursor one cell; it stops at the board's sides. */
export function moveCell(grid: Grid, cell: number, direction: Direction): number {
  const { row, col } = cellCoords(grid, cell);
  switch (direction) {
    case "up":
      return row > 0 ? cellIndex(grid, row - 1, col) : cell;
    case "down":
      return row < grid.height - 1 ? cellIndex(grid, row + 1, col) : cell;
    case "left":
      return col > 0 ? cellIndex(grid, row, col - 1) : cell;
    case "right":
      return col < grid.width - 1 ? cellIndex(grid, row, col + 1) : cell;
  }
}

/**
 * Where the cell cursor goes when shade mode turns on: a cell beside the edge cursor. `cell` stays
 * if it is one; otherwise the cell below or to the right, or the only one on the board's border.
 */
export function cellBeside(grid: Grid, edge: number, cell: number): number {
  const before = grid.edgeCells[edge * 2];
  const after = grid.edgeCells[edge * 2 + 1];
  if (cell === before || cell === after) return cell;
  return after === NONE ? before : after;
}

/**
 * Where the edge cursor goes when shade mode turns off: `edge` if it is a side of the cell cursor's
 * cell, otherwise that cell's top side.
 */
export function edgeBeside(grid: Grid, cell: number, edge: number): number {
  const sides = grid.cellEdges.subarray(cell * 4, cell * 4 + 4);
  return sides.includes(edge) ? edge : sides[0];
}

export const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/**
 * Keys that act on the edge under the cursor, or in shade mode the cell (where `cross` does
 * nothing), while the board has focus (Desktop artboard).
 */
export function boardCommand(key: string): Command | null {
  const direction = ARROWS[key];
  if (direction !== undefined) return { type: "move", direction };
  if (key === " " || key === "Enter") return { type: "cycle" };
  if (key === "x" || key === "X") return { type: "cross" };
  if (key === "Backspace" || key === "Delete") return { type: "erase" };
  return null;
}

export interface KeyInput {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/**
 * Shortcuts that work anywhere on the play screen: Z undo, Y redo, P pause, H hint, S shade mode
 * on or off, C check for mistakes, Escape to close the hint card, plus Ctrl/⌘ forms of undo and
 * redo.
 */
export function screenCommand(e: KeyInput): Command | null {
  if (e.altKey) return null;
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === "z") return { type: e.shiftKey ? "redo" : "undo" };
    if (key === "y") return { type: "redo" };
    return null;
  }
  if (key === "z") return { type: "undo" };
  if (key === "y") return { type: "redo" };
  if (key === "p") return { type: "pause" };
  if (key === "h") return { type: "hint" };
  if (key === "s") return { type: "shade" };
  if (key === "c") return { type: "check" };
  if (key === "escape") return { type: "close" };
  return null;
}

const STATE_WORDS = ["empty", "line", "cross"] as const;

/** Spoken and shown name of an edge, e.g. "Row 8 · between columns 4 and 5 · empty". 1-based. */
export function edgeLabel(grid: Grid, edge: number, state: EdgeState): string {
  const { horizontal, row, col } = edgeCoords(grid, edge);
  const where = horizontal
    ? `Row ${row + 1} · between columns ${col + 1} and ${col + 2}`
    : `Column ${col + 1} · between rows ${row + 1} and ${row + 2}`;
  return `${where} · ${STATE_WORDS[state]}`;
}

const SHADE_WORDS = ["not shaded", "inside", "outside"] as const;

/** Spoken and shown name of a cell in shade mode, e.g. "Row 3 · column 4 · clue 2 · inside". 1-based. */
export function shadeLabel(grid: Grid, cell: number, clue: number, shade: CellShade): string {
  const { row, col } = cellCoords(grid, cell);
  const has = clue === NO_CLUE ? "" : ` · clue ${clue}`;
  return `Row ${row + 1} · column ${col + 1}${has} · ${SHADE_WORDS[shade]}`;
}
