import { gradeLevel, MAX_RATED_CELLS } from "./grade.ts";
import { EdgeState, type Grid } from "./grid.ts";
import {
  DEFAULT_LEVEL,
  isLevel,
  LEVEL_SETTINGS,
  LEVELS,
  type Level,
  levelSolveOptions,
} from "./level.ts";
import { generateLoop, LOOP_THRESHOLDS, type LoopThresholds, thresholdCount } from "./loop.ts";
import { createPuzzle, deriveClues, NO_CLUE, type Puzzle } from "./puzzle.ts";
import { harderSteps, scarceShare } from "./rate.ts";
import { createRng, type Rng } from "./rng.ts";
import { type SolveResult, solve } from "./solver.ts";

/**
 * Version of the generator's output. The same seed, size and options give the same puzzle for the
 * same version (PRD FR-10). Bump it whenever any output changes, including through a change to the
 * solver's rules, which decide which clues can go.
 */
export const GENERATOR_VERSION = "8";

/**
 * Clue removal tests run block by block; a block is at most this many cells on a side. Each block's
 * tests start from the edges the rules decide with every clue in the block hidden.
 */
const BLOCK_SIZE = 2;
/** Clues put back in one round are more than this many rows or columns apart. */
const RESTORE_SPACING = 2;
/** Loops tried before giving up. Only 2×2 and rare small boards need a second; this bounds the loop. */
const MAX_ATTEMPTS = 100;
/**
 * Puzzles made at most to find one that plays like its level (`misfit`), on boards up to
 * `SEARCHED_CELLS` cells and on larger ones, where each takes seconds. Measured at 5×5 to 15×15: one
 * medium in 4 to 6 and one hard in 3 to 5 fits.
 */
const MAX_TRIES = 100;
const MAX_LARGE_TRIES = 5;
/**
 * Share of cells that keep a clue on medium boards larger than `SEARCHED_CELLS`. With the level's own
 * 48%, 3 in 12 boards of 20×20 and all of 20×36 came out hard; with this, none did.
 */
const LARGE_MEDIUM_CLUE_SHARE = 0.58;
/** Boards up to this many cells also have to fit their level's `scarceShare`. */
const SEARCHED_CELLS = 225;

/**
 * What a generated puzzle of each level must measure: harder steps per 100 lines (`harderSteps`)
 * and the share of moments with next to nothing to find (`scarceShare`). The ranges of the book's
 * puzzles (DECISIONS, "Difficulty calibrated to a book"), so they stay clear of `HARD_FROM` on both
 * sides. Easy needs none: its rules solve the puzzle, which is what easy means.
 */
const FIT = {
  medium: { harder: [0.9, 9], scarce: [0, 0.8] },
  hard: { harder: [13, Number.POSITIVE_INFINITY], scarce: [0.81, 1] },
} as const;

/**
 * Solves `puzzle` from `initial` (every edge unknown when left out). Generation judges every clue
 * removal by one of these, so the rules it allows (the level's) decide which clues can go. Records
 * no steps: the tests read only the status and edges.
 */
type RuleSolver = (puzzle: Puzzle, initial?: Uint8Array) => SolveResult;

export interface GenerateOptions {
  readonly width: number;
  readonly height: number;
  /** Any string from 1 to 128 characters. The core never picks one itself. */
  readonly seed: string;
  /** Default `LOOP_THRESHOLDS`. */
  readonly thresholds?: LoopThresholds;
  /**
   * Difficulty, default `DEFAULT_LEVEL`: the rules that judge every clue removal, the share of
   * cells that keep a clue (`LEVEL_SETTINGS`), and how the puzzle must play. `puzzle.meta.level` is
   * what the puzzle is rated (`gradeLevel`), which is another level when the board is too small for
   * this one (1×1 is always hard), or large and none of the few puzzles tried came out right.
   */
  readonly level?: Level;
  /**
   * Called after every clue removal test with the share of the work done, 0 to 1, never falling.
   * How many puzzles it takes to find one that fits is not known ahead, so each try covers half of
   * what is left. Purely informational: it does not change the result. Throw from it to stop
   * generation; the error propagates out of `generate`.
   */
  readonly onProgress?: (share: number) => void;
}

export interface GenerateStats {
  /** Puzzles made to find one that plays like its level. */
  readonly tries: number;
  /** Loops made for this puzzle, counting rejected ones. 1 unless a loop was rejected. */
  readonly attempts: number;
  readonly clueCount: number;
  /** Clue removal tests made for this puzzle. */
  readonly checks: number;
  /** Clues put back because the whole puzzle got stuck without them (a safeguard; normally 0). */
  readonly restored: number;
}

export interface GenerateResult {
  /**
   * Has `seed`, `meta.generator` = `GENERATOR_VERSION` and, below `DEFAULT_LEVEL`, `meta.level`
   * (`puzzleLevel` reads it).
   */
  readonly puzzle: Puzzle;
  /** The only solution, as edge states (`Line` and `Cross`). */
  readonly solution: Uint8Array;
  /**
   * `solve(puzzle)` with the level's rules from an empty board: status `solved`, steps for hints
   * (FR-6).
   */
  readonly solve: SolveResult;
  readonly stats: GenerateStats;
}

/**
 * Generates a puzzle with exactly one solution (PRD FR-7 to FR-10).
 *
 * 1. Make a random winding loop that meets the thresholds (`generateLoop`).
 * 2. Give every cell its clue (a cell with 4 lines gets none). If the rule
 *    solver cannot solve that (two loops can share every clue, as the L shapes on a 2×2 board do),
 *    try a new loop, with one more cell added after shaping than the last.
 * 3. In a seeded order, block by block, remove each clue if the rules still solve the whole puzzle
 *    without it (`removeClues`).
 * 4. Put back removed clues, chosen at random, until the level's share of cells has one
 *    (`addClues`; easier levels keep more clues).
 * 5. Solve the whole puzzle from scratch. While it gets stuck, put back removed clues next to the
 *    open edges, spread out, and solve again. A safeguard: step 3's tests reach the same end as
 *    solving from scratch, so this has not been needed in the benchmarks.
 * 6. Measure how the puzzle plays (`misfit`) and start over from a new loop until it plays like its
 *    level: the rules and clue share alone make as many hard puzzles as medium ones at either level.
 *    When none of the tries fits, keep the closest.
 *
 * "The rules" are the level's (`LEVEL_SETTINGS`) without lookahead, so no puzzle needs a guess,
 * unless those cannot solve the full clue set (1×1). The result is solved by them alone, which
 * proves it has one solution (PRD §9). Uses only the seeded generator and no clock, so it is
 * deterministic: try n > 0 draws from the seed `<seed>:<n>`, and the puzzle carries `seed`. Throws
 * `RangeError` for a bad size, seed, thresholds or level.
 */
export function generate(options: GenerateOptions): GenerateResult {
  const { width, height, seed, onProgress } = options;
  const thresholds = options.thresholds ?? LOOP_THRESHOLDS;
  // Each field by name, so a partial object (say, parsed JSON) fails here too.
  for (const name of ["minCoverage", "minSpan"] as const) {
    const share = thresholds[name];
    if (!(share >= 0 && share <= 1)) {
      throw new RangeError(`thresholds.${name} must be from 0 to 1, got ${share}`);
    }
  }
  const level = options.level ?? DEFAULT_LEVEL;
  if (!isLevel(level)) {
    throw new RangeError(`level must be one of ${LEVELS.join(", ")}, got ${String(level)}`);
  }
  // Checks the size and seed before any work.
  const grid = createPuzzle(width, height, undefined, { seed }).grid;
  for (let i = LEVELS.indexOf(level); i < LEVELS.length; i++) {
    const result = generateFitting(grid, seed, LEVELS[i], thresholds, onProgress);
    if (result !== null) return result;
  }
  throw new Error(`no usable loop after ${MAX_ATTEMPTS} attempts`);
}

/**
 * Makes puzzles at `level` until one plays like it, and returns that one or else the closest, rated.
 * Null when the level's rules solve no loop's full clue set.
 */
function generateFitting(
  grid: Grid,
  seed: string,
  level: Level,
  thresholds: LoopThresholds,
  onProgress: GenerateOptions["onProgress"],
): GenerateResult | null {
  const rated = level !== "easy" && grid.cellCount <= MAX_RATED_CELLS;
  const maxTries = !rated ? 1 : grid.cellCount <= SEARCHED_CELLS ? MAX_TRIES : MAX_LARGE_TRIES;
  let best: (Made & { readonly misfit: number }) | null = null;
  let tries = 0;
  while (tries < maxTries && best?.misfit !== 0) {
    const from = 1 - 0.5 ** tries;
    const size = rated ? (1 - from) / 2 : 1;
    const report = onProgress && ((share: number) => onProgress(from + size * share));
    const made = generateAt(
      grid,
      tries === 0 ? seed : `${seed}:${tries}`,
      level,
      thresholds,
      report,
    );
    if (made === null) break;
    tries++;
    const off = rated ? misfit({ grid, clues: made.clues }, level) : 0;
    if (best === null || off < best.misfit) best = { ...made, misfit: off };
  }
  if (best === null) return null;
  const { clues, solution, stats } = best;
  // A puzzle that fits grades at its level, since `FIT` keeps clear of the limits; no need to rate it.
  const grade = best.misfit === 0 ? level : gradeLevel({ grid, clues });
  // The default level leaves `meta.level` out, so its puzzles are the ones made before levels.
  const meta: Record<string, string> = { generator: GENERATOR_VERSION };
  if (grade !== DEFAULT_LEVEL) meta.level = grade;
  const puzzle = createPuzzle(grid.width, grid.height, clues, { seed, meta });
  return {
    puzzle,
    solution,
    solve: solve(puzzle, levelSolveOptions(grade)),
    stats: { ...stats, tries },
  };
}

/** How far `puzzle` is from playing like `level` (`FIT`): 0 when it does. */
function misfit(puzzle: Puzzle, level: "medium" | "hard"): number {
  const outside = (x: number, [min, max]: readonly [number, number]) =>
    Math.max(0, min - x, x - max);
  const { harder, scarce } = FIT[level];
  // Hard has no upper end, so the count can stop once it gets there.
  const steps = harderSteps(puzzle, level === "hard" ? harder[0] : undefined);
  const off = Number.isFinite(steps) ? outside(steps, harder) : 0;
  if (off > 0 || puzzle.grid.cellCount > SEARCHED_CELLS) return off;
  return outside(scarceShare(puzzle), scarce);
}

interface Made {
  readonly clues: Int8Array;
  readonly solution: Uint8Array;
  readonly stats: Omit<GenerateStats, "tries">;
}

/**
 * One puzzle at `level`, from a fresh seeded generator (steps 1 to 5): null when the level's rules
 * solve no loop's full clue set in `MAX_ATTEMPTS` loops.
 */
function generateAt(
  grid: Grid,
  seed: string,
  level: Level,
  thresholds: LoopThresholds,
  onProgress: GenerateOptions["onProgress"],
): Made | null {
  const minClueShare =
    level === "medium" && grid.cellCount > SEARCHED_CELLS
      ? LARGE_MEDIUM_CLUE_SHARE
      : LEVEL_SETTINGS[level].minClueShare;
  const ruleOptions = levelSolveOptions(level);
  // Without lookahead; with it, where the level has it, only for a board that needs it.
  const solvers = (ruleOptions.lookahead ? [false, true] : [false]).map(
    (lookahead): RuleSolver =>
      (puzzle, initial) =>
        solve(puzzle, { ...ruleOptions, lookahead, initial, steps: false }),
  );
  const rng = createRng(seed);
  for (let attempts = 1; attempts <= MAX_ATTEMPTS; attempts++) {
    const solution = generateLoop(grid, rng, thresholds, attempts - 1);
    const full = deriveClues(grid, solution).map((k) => (k === 4 ? NO_CLUE : k));
    const clues = full.slice();
    const work: Puzzle = { grid, clues };
    const rules = solvers.find((r) => r(work).status === "solved");
    if (rules === undefined) continue;
    const total = clues.filter((k) => k !== NO_CLUE).length;
    let checks = 0;
    removeClues(work, rng, rules, () => onProgress?.(++checks / total));
    addClues(work, full, rng, minClueShare);
    const restored = restoreClues(work, full, rng, rules);
    const clueCount = clues.filter((k) => k !== NO_CLUE).length;
    return { clues, solution, stats: { attempts, clueCount, checks, restored } };
  }
  return null;
}

/**
 * Step 3. Removes each clue whose removal leaves the puzzle solved by `rules`, in a seeded order,
 * block by block (`forEachBlock`). Changes `puzzle.clues`; calls `tested` after each test, one per
 * clue of the full set.
 *
 * Solving the whole board from scratch for every test costs too much on large boards, so a test
 * starts from its block's base: the edges `rules` decide with every clue of the block hidden. Every
 * puzzle that has all the clues outside the block has those edges in all its solutions, so starting
 * there is sound, and since the rules only add to what they know, a test ends where solving from
 * scratch would. Bases nest: the board is halved, the longer side first, down to blocks, and each
 * half's base is solved from its parent's once the halves before it are done, so it only has to work
 * out what the parent's base left open.
 *
 * "Ends where solving from scratch would" needs the rules to be monotone in both clues and edges:
 * knowing more edges, or having more clues, never loses a deduction. Every rule is sound, which is
 * not enough on its own, and monotonicity is measured, not proved. After the premature-loop fix in
 * `Engine.set` it held in every run (0 differences in 43,200 solves from random sound partial
 * states and block bases against solving from scratch; 116 before the fix). One theoretical gap is
 * left: the premature-loop rule skips a crossing that would complete the solution, which depends on
 * the total line count, and a dot is not queued again when a line is added elsewhere. The final
 * solve from an empty board in `restoreClues` guards the result: a puzzle the rules cannot solve
 * from scratch is never returned, at worst it keeps more clues than needed.
 */
function removeClues(puzzle: Puzzle, rng: Rng, rules: RuleSolver, tested: () => void): void {
  const { clues } = puzzle;
  forEachBlock(puzzle, rng, rules, (cells, base) => {
    const order = cells.filter((i) => clues[i] !== NO_CLUE);
    shuffle(order, rng);
    for (const i of order) {
      const k = clues[i];
      clues[i] = NO_CLUE;
      if (rules(puzzle, base).status !== "solved") clues[i] = k;
      tested();
    }
  });
}

/**
 * Calls `leaf` with the cells of each block (at most `BLOCK_SIZE` on a side) and the block's
 * base: the edges `rules` decide with every clue of the block hidden. The board is halved, the
 * longer side first, in a seeded order, and each half's base is solved from its parent's once the
 * halves before it are done.
 */
function forEachBlock(
  puzzle: Puzzle,
  rng: Rng,
  rules: RuleSolver,
  leaf: (cells: number[], base: Uint8Array) => void,
): void {
  const { grid } = puzzle;
  const visit = (top: number, left: number, bottom: number, right: number, base: Uint8Array) => {
    if (bottom - top <= BLOCK_SIZE && right - left <= BLOCK_SIZE) {
      leaf(cellsIn(grid, top, left, bottom, right), base);
      return;
    }
    const parts: [number, number, number, number][] = [];
    if (bottom - top >= right - left) {
      const mid = (top + bottom) >> 1;
      parts.push([top, left, mid, right], [mid, left, bottom, right]);
    } else {
      const mid = (left + right) >> 1;
      parts.push([top, left, bottom, mid], [top, mid, bottom, right]);
    }
    if (rng.int(2) === 1) parts.reverse();
    for (const [t, l, b, r] of parts) {
      const cells = cellsIn(grid, t, l, b, r);
      visit(t, l, b, r, hiddenBase(puzzle, rules, cells, base));
    }
  };
  visit(0, 0, grid.height, grid.width, new Uint8Array(grid.edgeCount));
}

/** The edges `rules` decide from `initial` with the clues of `cells` hidden. */
function hiddenBase(
  puzzle: Puzzle,
  rules: RuleSolver,
  cells: number[],
  initial: Uint8Array,
): Uint8Array {
  const clues = puzzle.clues.slice();
  for (const i of cells) clues[i] = NO_CLUE;
  return rules({ grid: puzzle.grid, clues }, initial).edges;
}

/**
 * Step 4: puts back removed clues (in `full`, not in `puzzle.clues`), in a seeded random order,
 * until at least `share` of the cells have a clue or none is left.
 */
function addClues(puzzle: Puzzle, full: Int8Array, rng: Rng, share: number): void {
  const { clues } = puzzle;
  const removed: number[] = [];
  let count = 0;
  for (let i = 0; i < clues.length; i++) {
    if (clues[i] !== NO_CLUE) count++;
    else if (full[i] !== NO_CLUE) removed.push(i);
  }
  const want = Math.min(removed.length, thresholdCount(share, clues.length) - count);
  if (want <= 0) return;
  shuffle(removed, rng);
  for (let n = 0; n < want; n++) clues[removed[n]] = full[removed[n]];
}

/**
 * Step 5: solve from scratch; while stuck, put back removed clues of cells next to an open edge
 * (or, if there are none, any removed clues), keeping each round's picks spread out. Terminates
 * because each round puts back at least one clue and the full clue set solves. Returns how many it
 * put back.
 */
function restoreClues(puzzle: Puzzle, full: Int8Array, rng: Rng, rules: RuleSolver): number {
  const { grid, clues } = puzzle;
  let restored = 0;
  for (;;) {
    const result = rules(puzzle);
    if (result.status === "solved") return restored;
    const removed: number[] = [];
    const nearOpen: number[] = [];
    for (let i = 0; i < grid.cellCount; i++) {
      if (clues[i] !== NO_CLUE || full[i] === NO_CLUE) continue;
      removed.push(i);
      for (let j = 0; j < 4; j++) {
        if (result.edges[grid.cellEdges[i * 4 + j]] === EdgeState.Unknown) {
          nearOpen.push(i);
          break;
        }
      }
    }
    const candidates = nearOpen.length > 0 ? nearOpen : removed;
    shuffle(candidates, rng);
    const blocked = new Uint8Array(grid.cellCount);
    for (const i of candidates) {
      if (blocked[i]) continue;
      clues[i] = full[i];
      restored++;
      forEachNear(grid, i, RESTORE_SPACING, (x) => {
        blocked[x] = 1;
      });
    }
  }
}

/** Cells in rows `top` to `bottom - 1` and columns `left` to `right - 1`, row by row. */
function cellsIn(grid: Grid, top: number, left: number, bottom: number, right: number): number[] {
  const cells: number[] = [];
  for (let r = top; r < bottom; r++) {
    for (let c = left; c < right; c++) cells.push(r * grid.width + c);
  }
  return cells;
}

/** Calls `visit` with every cell at most `radius` rows and `radius` columns away from cell `i`. */
function forEachNear(grid: Grid, i: number, radius: number, visit: (cell: number) => void): void {
  const W = grid.width;
  const r = Math.floor(i / W);
  const c = i % W;
  const rowEnd = Math.min(grid.height - 1, r + radius);
  const colEnd = Math.min(W - 1, c + radius);
  for (let rr = Math.max(0, r - radius); rr <= rowEnd; rr++) {
    for (let cc = Math.max(0, c - radius); cc <= colEnd; cc++) visit(rr * W + cc);
  }
}

/** Fisher–Yates shuffle in place with the seeded generator. */
function shuffle(items: number[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = items[i];
    items[i] = items[j];
    items[j] = t;
  }
}
