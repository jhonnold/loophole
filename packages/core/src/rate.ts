import { EdgeState, type Grid } from "./grid.ts";
import { LEVEL_SETTINGS } from "./level.ts";
import type { Puzzle } from "./puzzle.ts";
import { GROUP_RULES, type RuleId, type Step } from "./rules.ts";
import { type SolveOptions, solve } from "./solver.ts";
import { addAround, LINES_ONLY } from "./support.ts";

// How hard a puzzle plays, measured by solving it the way a player does (DECISIONS, "Difficulty
// calibrated to a book"): `harderSteps` counts how often the easy rules run dry, `scarceShare` how
// often there is next to nothing to find.

const EASY: SolveOptions = { rules: [], parity: false, lookahead: false };
const CORNERS: SolveOptions = { rules: ["corners"], parity: false, lookahead: false };
const MEDIUM: SolveOptions = { rules: LEVEL_SETTINGS.medium.rules, lookahead: false };
const EVERY_RULE: SolveOptions = { lookahead: false };

/** Crosses the play settings can place by themselves (FR-33), so they cost a player nothing. */
const AUTO_FILLED: ReadonlySet<RuleId> = new Set(["clue-satisfied", "dot-full", "loop-complete"]);

/** What a step costs a player to see: 0 auto-filled, 1 an easy rule, more for the others. */
function stepCost({ rule }: Step): number {
  if (AUTO_FILLED.has(rule)) return 0;
  if (GROUP_RULES.corners.includes(rule)) return 2;
  if (rule === "parity") return 3;
  if (GROUP_RULES.colouring.includes(rule) || GROUP_RULES.connectivity.includes(rule)) return 4;
  return rule === "lookahead" ? 6 : 1;
}

/** A solve's steps and, for each, the indices of the steps it rests on, its own included. */
interface Trace {
  readonly steps: readonly Step[];
  readonly support: readonly ReadonlySet<number>[];
}

/** Solves `puzzle` on from `board` and works out what each step rests on (see `support.ts`). */
function trace(puzzle: Puzzle, board: Uint8Array, rules: SolveOptions): Trace {
  const { steps } = solve(puzzle, { ...rules, initial: board, explain: true });
  const decided = new Map<number, { readonly by: number; readonly line: boolean }>();
  const support: Set<number>[] = [];
  for (const [i, step] of steps.entries()) {
    const reason = new Set<number>(step.sides?.edges);
    addAround(puzzle.grid, reason, step.cells, step.dots);
    for (const s of step.probe?.steps ?? []) addAround(puzzle.grid, reason, s.cells, s.dots);
    const on = new Set([i]);
    for (const e of reason) {
      const d = decided.get(e);
      if (d === undefined || (LINES_ONLY.has(step.rule) && !d.line)) continue;
      for (const s of support[d.by]) on.add(s);
    }
    support.push(on);
    for (const c of step.changes) {
      decided.set(c.edge, { by: i, line: c.state === EdgeState.Line });
    }
  }
  return { steps, support };
}

/** Marks on `board` everything the steps `on` decided. */
function apply(board: Uint8Array, steps: readonly Step[], on: ReadonlySet<number>): void {
  for (const i of on) for (const c of steps[i].changes) board[c.edge] = c.state;
}

function openEdges(board: Uint8Array): number {
  let n = 0;
  for (const s of board) if (s === EdgeState.Unknown) n++;
  return n;
}

/**
 * How many harder steps `puzzle` takes per 100 lines of its loop: 0 when the easy rules solve it.
 * Each time they get stuck, the solver takes the harder step that opens up the most (with the fewest
 * others it needs first) and goes back to the easy rules. So one harder step early on counts once,
 * however much of the board it unlocks. Infinite when the puzzle can't be solved without lookahead.
 * A loop shorter than ten lines counts as ten, so one harder step never makes a tiny board hard.
 * Stops counting at `most`, for a caller that only asks whether the puzzle reaches it.
 */
export function harderSteps(puzzle: Puzzle, most = Number.POSITIVE_INFINITY): number {
  const solved = solve(puzzle, { ...EVERY_RULE, steps: false });
  if (solved.status !== "solved") return Number.POSITIVE_INFINITY;
  const lines = Math.max(10, solved.edges.filter((s) => s === EdgeState.Line).length);
  const easy = (initial?: Uint8Array) => solve(puzzle, { ...EASY, initial, steps: false }).edges;
  let board = easy();
  let taken = 0;
  while (openEdges(board) > 0 && (100 * taken) / lines < most) {
    const next =
      bestHarderStep(puzzle, board, easy, MEDIUM) ??
      bestHarderStep(puzzle, board, easy, EVERY_RULE);
    if (next === null) return Number.POSITIVE_INFINITY;
    taken += next.taken;
    board = next.board;
  }
  return (100 * taken) / lines;
}

/** The harder step to take from `board`, where the easy rules are stuck, and the board after it. */
function bestHarderStep(
  puzzle: Puzzle,
  board: Uint8Array,
  easy: (initial: Uint8Array) => Uint8Array,
  rules: SolveOptions,
): { readonly taken: number; readonly board: Uint8Array } | null {
  const { steps, support } = trace(puzzle, board, rules);
  const taken = support.map((on) => [...on].filter((i) => stepCost(steps[i]) > 1).length);
  const fewest = Math.min(...taken.filter((n) => n > 0));
  let best: { taken: number; board: Uint8Array; open: number } | null = null;
  const tried: Uint8Array[] = [];
  for (const [i, step] of steps.entries()) {
    if (taken[i] !== fewest) continue;
    // A step an earlier try already led to can't open up more than that try did.
    if (tried.some((t) => step.changes.every((c) => t[c.edge] === c.state))) continue;
    const marked = board.slice();
    apply(marked, steps, support[i]);
    const after = easy(marked);
    tried.push(after);
    const open = openEdges(after);
    if (best === null || open < best.open) best = { taken: fewest, board: after, open };
  }
  return best;
}

/** At most this many lines to find is scarce (`scarceShare`). */
const SCARCE_LINES = 2;
/** Simplest first; the next set is tried only while no line costs `EASY_ENOUGH` or less. */
const SEARCH_RULES: readonly SolveOptions[] = [EASY, CORNERS, MEDIUM, EVERY_RULE, {}];
const EASY_ENOUGH = 3;

/**
 * How often a player has to hunt: the share, 0 to 1, of moments in the solve with at most two lines
 * to find. A moment's lines are the cheapest ones left, where a line costs the steps it rests on
 * (`stepCost`, auto-filled crosses free); the player draws them all and looks again.
 */
export function scarceShare(puzzle: Puzzle): number {
  const { grid } = puzzle;
  const solution = solve(puzzle, { steps: false }).edges;
  const board = new Uint8Array(grid.edgeCount);
  let moments = 0;
  let scarce = 0;
  const isOpenLine = (e: number) =>
    board[e] === EdgeState.Unknown && solution[e] === EdgeState.Line;
  for (;;) {
    autoFill(puzzle, board);
    if (!board.some((_, e) => isOpenLine(e))) return moments > 0 ? scarce / moments : 0;
    const cheapest = new Map<number, { cost: number; on: ReadonlySet<number>; from: Trace }>();
    let least = Number.POSITIVE_INFINITY;
    for (const rules of SEARCH_RULES) {
      const from = trace(puzzle, board, rules);
      for (const [i, on] of from.support.entries()) {
        let cost = 0;
        for (const s of on) cost += stepCost(from.steps[s]);
        for (const { edge } of from.steps[i].changes) {
          if (!isOpenLine(edge) || cost >= (cheapest.get(edge)?.cost ?? Number.POSITIVE_INFINITY))
            continue;
          cheapest.set(edge, { cost, on, from });
          least = Math.min(least, cost);
        }
      }
      if (least <= EASY_ENOUGH) break;
    }
    const found = [...cheapest.values()].filter((l) => l.cost === least);
    if (found.length === 0) return 1;
    for (const { on, from } of found) apply(board, from.steps, on);
    moments++;
    if (found.length <= SCARCE_LINES) scarce++;
  }
}

/** Crosses what the play settings cross: a finished clue's other sides, a full dot's other edges. */
function autoFill({ grid, clues }: Puzzle, board: Uint8Array): void {
  for (let i = 0; i < grid.cellCount; i++) {
    if (clues[i] > 0) crossRest(board, grid.cellEdges, i, clues[i]);
  }
  for (let d = 0; d < grid.dotCount; d++) crossRest(board, grid.dotEdges, d, 2);
}

/** Crosses the open edges of the four in `list` at `at` when `full` of them are lines. */
function crossRest(board: Uint8Array, list: Grid["cellEdges"], at: number, full: number): void {
  const edges = [0, 1, 2, 3].map((j) => list[at * 4 + j]).filter((e) => e >= 0);
  if (edges.filter((e) => board[e] === EdgeState.Line).length !== full) return;
  for (const e of edges) if (board[e] === EdgeState.Unknown) board[e] = EdgeState.Cross;
}
