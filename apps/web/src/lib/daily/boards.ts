import { createGrid, encodeEdges, type Grid } from "@loophole/core";
import type { Progress } from "../game/progress.ts";
import type { DailyWeek, WeekPuzzle } from "./api.ts";
import type { SavedBoard } from "./view.ts";

export interface BoardSources {
  /** The save on this device: the account's copy, or a guest's. */
  readonly local: (puzzleId: string, grid: Grid) => Promise<Progress | null>;
  /** A puzzle's clue string, or null when it can't be read. */
  readonly clues: (puzzleId: string) => Promise<string | null>;
  /** Asked once the saves are read, since who is logged in is known by then. */
  readonly guest: () => boolean;
}

/**
 * The player's boards in a week, by puzzle id: this device's save wins over the server's, which may
 * not have it yet. The server never sends a guest today's clues, so the week comes back with those
 * of the puzzles that a guest has started here.
 */
export async function withBoards(week: DailyWeek, { local, clues, guest }: BoardSources) {
  const saves: Record<string, SavedBoard> = {};
  const add = async (p: WeekPuzzle): Promise<WeekPuzzle> => {
    if (p.puzzleId === null) return p;
    const here = await local(p.puzzleId, createGrid(p.size, p.size));
    const saved = here === null ? p.progress : { ...here, edges: encodeEdges(here.edges) };
    if (saved === null) return p;
    saves[p.puzzleId] = saved;
    return p.clues === null && guest() ? { ...p, clues: await clues(p.puzzleId) } : p;
  };
  const days = await Promise.all(
    week.days.map(async (d) => ({ ...d, puzzles: await Promise.all(d.puzzles.map(add)) })),
  );
  return { week: { ...week, days }, saves };
}
