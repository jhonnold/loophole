import { pattern } from "../game/patterns.ts";
import type { Frame } from "./lessons.ts";

// The worked example on How to play: a 3×3 puzzle with two numbers, from empty to solved. Each step
// draws its move dashed, and the next one starts with it drawn in.

/** The board so far: each step adds its move. */
let edges: Uint8Array = pattern(3, 3, ".0..3....", () => ({})).edges;

/** The next step: its words, the cells it rests on and its move (`ghostLines`, `ghostCrosses`). */
function step(caption: string, spec: Parameters<typeof pattern>[3] = () => ({})): Frame {
  const { puzzle, marks } = pattern(3, 3, ".0..3....", spec);
  const before = edges;
  edges = new Uint8Array(before);
  for (const [e, state] of marks.ghosts) edges[e] = state;
  return { caption, puzzle, edges: before, marks };
}

export const EXAMPLE: readonly Frame[] = [
  step("A small puzzle with two numbers. A cell without a number can have any number of lines."),
  step("Start with the 0. The loop uses none of its sides, so cross all four.", (a) => ({
    cells: [a.cell(0, 1)],
    ghostCrosses: [a.h(0, 1), a.v(0, 1), a.v(0, 2), a.h(1, 1)],
  })),
  step("The 3 shares one of those crossed sides. It needs all three sides that are left.", (a) => ({
    cells: [a.cell(1, 1)],
    ghostLines: [a.v(1, 1), a.v(1, 2), a.h(2, 1)],
  })),
  step(
    "Both dots on the bottom of the 3 now have two lines. The loop never touches itself, so cross their other edges.",
    (a) => ({ ghostCrosses: [a.h(2, 0), a.v(2, 1), a.h(2, 2), a.v(2, 2)] }),
  ),
  step(
    "The edges at the top lead to dead ends beside the 0, so the loop can't use them. Cross them too.",
    (a) => ({ ghostCrosses: [a.h(0, 0), a.v(0, 0), a.h(0, 2), a.v(0, 3)] }),
  ),
  step(
    "A line can't just stop. From both ends there is only one way to go, and the two ends meet.",
    (a) => ({
      ghostLines: [
        a.h(1, 0),
        a.v(1, 0),
        a.v(2, 0),
        a.h(3, 0),
        a.h(3, 1),
        a.h(3, 2),
        a.v(2, 3),
        a.v(1, 3),
        a.h(1, 2),
      ],
    }),
  ),
  step(
    "Solved: one closed loop, no lines around the 0 and three around the 3. No other loop fits.",
  ),
];
