import {
  createGrid,
  decodeEdges,
  dotCoords,
  EdgeState,
  edgeCoords,
  type Grid,
} from "@loophole/core";
import { insideCells } from "./inside.ts";

// A puzzle drawn small, for the books on Today and Puzzles: in cell units, and as few SVG elements
// as it takes, since a spread shows up to twelve and a 100×100 has 10,201 dots.

/** Boards with a longer side than this show no digits: they'd be too small to read. */
const MAX_DIGIT_SIDE = 30;

export interface Preview {
  readonly viewBox: string;
  readonly dots: string;
  readonly dotWidth: number;
  readonly lines: string;
  readonly lineWidth: number;
  /** The inside of the loop; empty until solved. */
  readonly wash: string;
  /** One x and one y per digit of `text`, as an SVG `<text>` takes them; null for no digits. */
  readonly digits: { readonly x: string; readonly y: string; readonly text: string } | null;
}

/**
 * The drawing for a `width` × `height` board. `clues` and `edges` are wire strings
 * (`docs/FORMAT.md`); null leaves them out, for a daily that isn't opened yet.
 */
export function preview(
  width: number,
  height: number,
  clues: string | null,
  edges: string | null,
  solved: boolean,
): Preview {
  const grid = createGrid(width, height);
  const side = Math.max(width, height);
  // Bigger boards get heavier strokes, so they still show once scaled down.
  const [dotWidth, lineWidth] = side <= 10 ? [0.13, 0.12] : side <= 15 ? [0.17, 0.16] : [0.2, 0.2];
  const states = edges === null ? null : decodeEdges(grid, edges);
  let dots = "";
  for (let d = 0; d < grid.dotCount; d++) {
    const { row, col } = dotCoords(grid, d);
    dots += `M${col} ${row}h0`;
  }
  return {
    viewBox: `-0.35 -0.35 ${width + 0.7} ${height + 0.7}`,
    dots,
    dotWidth,
    lines: states === null ? "" : linePath(grid, states),
    lineWidth,
    wash: states === null || !solved ? "" : washPath(grid, states),
    digits: clues === null || side > MAX_DIGIT_SIDE ? null : digitText(width, clues),
  };
}

function linePath(grid: Grid, states: Uint8Array): string {
  let d = "";
  for (let e = 0; e < grid.edgeCount; e++) {
    if (states[e] !== EdgeState.Line) continue;
    const { horizontal, row, col } = edgeCoords(grid, e);
    d += `M${col} ${row}${horizontal ? "h1" : "v1"}`;
  }
  return d;
}

function washPath(grid: Grid, states: Uint8Array): string {
  const inside = insideCells(grid, states);
  let d = "";
  for (let c = 0; c < grid.cellCount; c++) {
    if (inside[c] === 1) d += `M${c % grid.width} ${Math.floor(c / grid.width)}h1v1h-1z`;
  }
  return d;
}

function digitText(width: number, clues: string) {
  const x: number[] = [];
  const y: number[] = [];
  let text = "";
  for (let c = 0; c < clues.length; c++) {
    if (clues[c] === ".") continue;
    x.push((c % width) + 0.5);
    // The baseline: 0.71 down the cell centres a 0.58 digit.
    y.push(Math.floor(c / width) + 0.71);
    text += clues[c];
  }
  return { x: x.join(" "), y: y.join(" "), text };
}
