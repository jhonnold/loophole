import { setTimeout } from "node:timers/promises";
import { createRng } from "@loophole/core";
import type { PhotoCell, PhotoPoint, PhotoReading } from "../ports.ts";

/**
 * Turns what a vision model saw in a photo into a grid. The model reads digits and places them in
 * the photo well, but it loses count of cells, puts a corner a cell off now and then, and sometimes
 * a whole reading is nonsense. So the cells are worked out here: the grid is the perspective view
 * that puts every digit nearest the middle of a cell, readings that fit no such view are left out,
 * and the rest vote on each cell.
 */

/** What several readings of one photo come to, for a grid of the size the player gave. */
export type PlacedGrid =
  /** Row-major; "?" where the readings disagree or none could read the digit. */
  | { readonly kind: "placed"; readonly cells: readonly PhotoCell[] }
  /** The digits fit, but the photo's grid is smaller than that. */
  | { readonly kind: "smaller"; readonly width: number; readonly height: number }
  /** Too few readings fit the size to trust any. A grid larger than the given size ends here. */
  | { readonly kind: "no-fit" };

/** Readings that must fit before their vote counts: a single one can be wrong without a sign. */
export const MIN_TRUSTED = 2;
/** The worst misfit (see `measure`) of a trusted reading. Random positions come to about 0.7. */
const MAX_MISFIT = 0.25;
/** The largest share of digits a trusted reading may have outside the grid or in a taken cell. */
const MAX_STRAY = 0.03;
/** A misfit this small needs no further search. */
const CLEAR_FIT = 0.01;
/** Guesses at where the corners really are, for each reading. */
const CORNER_TRIES = 1500;

/** The eight numbers of a perspective view from the photo to the grid, whose unit is one cell. */
type View = readonly number[];

interface Fit {
  readonly view: View;
  readonly misfit: number;
  readonly stray: number;
}

export interface GridSize {
  readonly width: number;
  readonly height: number;
}

/** Takes a tenth of a second or so, and longer when nothing fits; other work goes on in between. */
export async function placeDigits(
  readings: readonly PhotoReading[],
  width: number,
  height: number,
): Promise<PlacedGrid> {
  const size = { width, height };
  const own: (Fit | null)[] = [];
  for (const reading of readings) {
    own.push(searchView(reading, size));
    // A timer and not `setImmediate`, which Bun may run before the requests that wait.
    await setTimeout(0);
  }
  const trusted = readings.flatMap((reading) => {
    // They all show the same photo, so a view found from one may suit another better than its own.
    const fits = own.flatMap((fit) => (fit === null ? [] : [refine(fit.view, reading, size)]));
    if (fits.length === 0) return [];
    const fit = fits.reduce((a, b) => (b.misfit < a.misfit ? b : a));
    const good = fit.misfit <= MAX_MISFIT && fit.stray <= MAX_STRAY * reading.digits.length;
    return good ? [{ reading, view: fit.view }] : [];
  });
  if (trusted.length < MIN_TRUSTED) return { kind: "no-fit" };

  const grids = trusted.map(({ reading, view }) => fill(reading, view, size));
  const cells = Array.from({ length: width * height }, (_, cell) => vote(grids, cell));

  // Digits of a smaller grid fit a larger one just as well; only the corners tell.
  const spans = trusted.map(({ reading, view }) => cornerSpan(reading, view));
  const seen = {
    width: Math.round(median(spans.map((span) => span.width))),
    height: Math.round(median(spans.map((span) => span.height))),
  };
  const used = usedSize(cells, size);
  if (
    (seen.width < width && used.width <= seen.width) ||
    (seen.height < height && used.height <= seen.height)
  ) {
    return {
      kind: "smaller",
      width: Math.min(seen.width, width),
      height: Math.min(seen.height, height),
    };
  }
  return { kind: "placed", cells };
}

/** The best view for one reading, starting from its corners and from places near them. */
function searchView(reading: PhotoReading, size: GridSize): Fit | null {
  const { width, height } = size;
  const count = reading.digits.length;
  // With far more digits than cells, too many are stray in any view.
  if (count === 0 || count - width * height > MAX_STRAY * count) return null;
  const dots = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const rng = createRng("photo-grid");
  let best: Fit | null = null;
  for (let i = 0; i < CORNER_TRIES; i++) {
    // The corners as given first, then moved by up to a cell, and every third time up to two.
    const reach = i === 0 ? 0 : i % 3 === 0 ? 2 : 1;
    const shift = () => reach * (2 * rng.float() - 1);
    const moved = dots.map((dot) => ({ x: dot.x + shift(), y: dot.y + shift() }));
    const view = solveView(reading.corners, moved);
    if (view === null) continue;
    let fit = measure(view, reading, size);
    if (best === null || fit.misfit < best.misfit + 0.15) fit = refine(view, reading, size);
    if (best === null || fit.misfit < best.misfit) best = fit;
    if (best.misfit < CLEAR_FIT) break;
  }
  return best;
}

/** Improves a view: solves it again with each digit in the middle of the cell it falls in. */
function refine(start: View, reading: PhotoReading, size: GridSize): Fit {
  let best = measure(start, reading, size);
  for (let i = 0; i < 6; i++) {
    const seen = reading.digits.map((digit) => look(best.view, digit));
    const middles = seen.map(({ x, y }) => ({ x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 }));
    // Digits far from a middle are likely in the wrong cell; they count less.
    const weights = seen.map((p, k) => 1 / (1 + 30 * distance2(p, middles[k])));
    const view = solveView(reading.digits, middles, weights);
    if (view === null) break;
    const next = measure(view, reading, size);
    if (next.misfit >= best.misfit - 1e-6) break;
    best = next;
  }
  return best;
}

/**
 * How badly a view suits a reading: the digits' mean squared distance from the middle of their cell,
 * from 0 to 1 at half a cell or more, with 1 for a digit outside the grid or in a taken cell.
 */
function measure(view: View, reading: PhotoReading, { width, height }: GridSize): Fit {
  const taken = new Uint8Array(width * height);
  let sum = 0;
  let stray = 0;
  for (const digit of reading.digits) {
    const p = look(view, digit);
    const cell = cellAt(p, width, height);
    if (cell === null || taken[cell] === 1) {
      stray++;
      sum++;
      continue;
    }
    taken[cell] = 1;
    const dx = p.x - Math.floor(p.x) - 0.5;
    const dy = p.y - Math.floor(p.y) - 0.5;
    sum += Math.min(1, 4 * (dx * dx + dy * dy));
  }
  return { view, misfit: sum / Math.max(1, reading.digits.length), stray };
}

function fill(reading: PhotoReading, view: View, { width, height }: GridSize): PhotoCell[] {
  const cells = Array<PhotoCell>(width * height).fill(".");
  for (const digit of reading.digits) {
    const cell = cellAt(look(view, digit), width, height);
    if (cell !== null && cells[cell] === ".") cells[cell] = digit.clue;
  }
  return cells;
}

/** What more than half of the grids have in `cell`, else "?". */
function vote(grids: readonly (readonly PhotoCell[])[], cell: number): PhotoCell {
  const votes = grids.map((grid) => grid[cell]);
  return votes.find((v) => votes.filter((other) => other === v).length * 2 > votes.length) ?? "?";
}

/** The grid's size going by the corners a reading gave. */
function cornerSpan({ corners }: PhotoReading, view: View): GridSize {
  const [topLeft, topRight, bottomRight, bottomLeft] = corners.map((corner) => look(view, corner));
  return {
    width: (topRight.x + bottomRight.x - topLeft.x - bottomLeft.x) / 2,
    height: (bottomLeft.y + bottomRight.y - topLeft.y - topRight.y) / 2,
  };
}

/** The size of the smallest rectangle around every cell that isn't empty. */
function usedSize(cells: readonly PhotoCell[], { width }: GridSize): GridSize {
  const filled = cells.flatMap((cell, i) => (cell === "." ? [] : [i]));
  const xs = filled.map((i) => i % width);
  const ys = filled.map((i) => Math.floor(i / width));
  return {
    width: Math.max(...xs) - Math.min(...xs) + 1,
    height: Math.max(...ys) - Math.min(...ys) + 1,
  };
}

function cellAt({ x, y }: PhotoPoint, width: number, height: number): number | null {
  const inside = x >= 0 && y >= 0 && x < width && y < height;
  return inside ? Math.floor(y) * width + Math.floor(x) : null;
}

/** Where a point of the photo lies on the grid. */
function look(v: View, { x, y }: PhotoPoint): PhotoPoint {
  const depth = v[6] * x + v[7] * y + 1;
  return { x: (v[0] * x + v[1] * y + v[2]) / depth, y: (v[3] * x + v[4] * y + v[5]) / depth };
}

/** The view that takes `from` (photo) to `to` (grid) with the least squared error, or null. */
function solveView(
  from: readonly PhotoPoint[],
  to: readonly PhotoPoint[],
  weights?: readonly number[],
): View | null {
  // Normal equations: 8 unknowns, the right-hand side in the last column.
  const m = Array.from({ length: 8 }, () => Array<number>(9).fill(0));
  const add = (row: readonly number[], value: number, weight: number) => {
    for (let i = 0; i < 8; i++) {
      if (row[i] === 0) continue;
      for (let j = 0; j < 8; j++) m[i][j] += weight * row[i] * row[j];
      m[i][8] += weight * row[i] * value;
    }
  };
  from.forEach(({ x, y }, i) => {
    const target = to[i];
    const weight = weights?.[i] ?? 1;
    add([x, y, 1, 0, 0, 0, -target.x * x, -target.x * y], target.x, weight);
    add([0, 0, 0, x, y, 1, -target.y * x, -target.y * y], target.y, weight);
  });
  return eliminate(m);
}

/** Solves a square system whose last column is the right-hand side; null when it has no one answer. */
function eliminate(m: number[][]): number[] | null {
  for (let i = 0; i < m.length; i++) {
    let pivot = i;
    for (let r = i + 1; r < m.length; r++) {
      if (Math.abs(m[r][i]) > Math.abs(m[pivot][i])) pivot = r;
    }
    if (Math.abs(m[pivot][i]) < 1e-12) return null;
    [m[i], m[pivot]] = [m[pivot], m[i]];
    for (let r = 0; r < m.length; r++) {
      if (r === i) continue;
      const factor = m[r][i] / m[i][i];
      for (let j = i; j <= m.length; j++) m[r][j] -= factor * m[i][j];
    }
  }
  return m.map((row, i) => row[m.length] / row[i]);
}

function distance2(a: PhotoPoint, b: PhotoPoint): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function median(values: readonly number[]): number {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}
