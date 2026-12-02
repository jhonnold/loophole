import type { PuzzleWireV1 } from "./format.ts";
import { LARGE_BUILTINS } from "./large-builtins.ts";

/** A puzzle that ships with Loophole: the web app's built-in boards, also stored by the server. */
export interface BuiltinPuzzle {
  /** Stable id, the same in the web app and in the server's database. */
  readonly id: string;
  /** Short display name, e.g. "Small". */
  readonly name: string;
  readonly wire: PuzzleWireV1;
}

/**
 * The built-in puzzles in wire format (docs/FORMAT.md), each with exactly one solution. The 7×7 is
 * the one on the Play artboard and the 10×10 the one on the Night and Desktop artboards. The large
 * ones (20×20 to 100×100) are for layout and performance work and show every clue. Plain data: no
 * solutions ship with them. Each has its level in `meta.level`, as generated puzzles do: the easiest
 * level whose rules solve it (`builtins.test.ts` checks it), left out at hard, the default.
 */
export const BUILTIN_PUZZLES: readonly BuiltinPuzzle[] = [
  {
    id: "tiny-5",
    name: "Tiny",
    wire: { v: 1, width: 5, height: 5, clues: "..0.......3.1.0.3.1......" },
  },
  {
    id: "small-7",
    name: "Small",
    wire: { v: 1, width: 7, height: 7, clues: ".11..0..23.2......2.21.0....1....01.1..3..0..1..1" },
  },
  {
    id: "medium-10",
    name: "Regular",
    wire: {
      v: 1,
      width: 10,
      height: 10,
      clues:
        ".0.0..0.1.....1..2..3.0.21.1.1..0.3....22......3..2.1...01.121.32.....2...013.1...20....3..2....0...",
    },
  },
  ...LARGE_BUILTINS,
];
