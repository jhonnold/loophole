import type { Grid } from "./grid.ts";
import type { RuleId } from "./rules.ts";

/**
 * Rules that read only lines (or nothing) on the board, so no earlier cross is a reason for them:
 * a satisfied clue or a full dot counts lines, a premature loop follows them, a 0 needs nothing.
 */
export const LINES_ONLY: ReadonlySet<RuleId> = new Set([
  "clue-zero",
  "clue-satisfied",
  "dot-full",
  "premature-loop",
  "loop-complete",
]);

/** Adds the edges around `cells` and `dots` to `need`. */
export function addAround(
  grid: Grid,
  need: Set<number>,
  cells: readonly number[],
  dots: readonly number[],
): void {
  for (const c of cells) for (let j = 0; j < 4; j++) need.add(grid.cellEdges[c * 4 + j]);
  for (const d of dots) {
    for (let j = 0; j < 4; j++) {
      const e = grid.dotEdges[d * 4 + j];
      if (e >= 0) need.add(e);
    }
  }
}
