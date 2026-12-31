import { type Level, serializePuzzle } from "@loophole/core";
import type { PlayProgress } from "../domain.ts";
import type { AttemptManager, AttemptView } from "./attempt-manager.ts";
import { type DailyManager, dailyLevel } from "./daily-manager.ts";
import { weekOf } from "./days.ts";
import type { LeaderboardManager } from "./leaderboard-manager.ts";
import type { ProgressManager } from "./progress-manager.ts";
import type { PuzzleManager } from "./puzzle-manager.ts";

/** A daily puzzle as a page of the book of dailies shows it. */
export interface WeekPuzzle {
  readonly size: number;
  readonly level: Level;
  /** Null while the puzzle isn't ready; everything below is then empty. */
  readonly puzzleId: string | null;
  /** How many ranked solves it has, and the fastest one's time. */
  readonly solvers: number;
  readonly fastestMs: number | null;
  /** The clue string; null for today's puzzle until the viewer has started their attempt. */
  readonly clues: string | null;
  readonly attempt: AttemptView | null;
  /** The viewer's saved board, held back with the clues. */
  readonly progress: PlayProgress | null;
}

export interface DailyWeek {
  readonly today: string;
  /** When the next day's puzzles come out: the next 00:00 UTC. */
  readonly nextAt: number;
  /** The first day that had dailies. */
  readonly firstDay: string;
  /** Monday to Sunday. A day to come has its level and no puzzles. */
  readonly days: readonly {
    readonly day: string;
    readonly level: Level;
    readonly puzzles: readonly WeekPuzzle[];
  }[];
}

export interface DailyWeekManagerDeps {
  readonly dailies: DailyManager;
  readonly attempts: AttemptManager;
  readonly leaderboards: LeaderboardManager;
  readonly progress: ProgressManager;
  readonly puzzles: PuzzleManager;
}

/**
 * A week of the book of dailies on Today (PRD FR-22): each day's puzzles with how others did and
 * where the viewer stands.
 */
export class DailyWeekManager {
  readonly #deps: DailyWeekManagerDeps;

  constructor(deps: DailyWeekManagerDeps) {
    this.#deps = deps;
  }

  /**
   * The week with `day` in it (today by default), as `viewerId` sees it (null for a guest). Throws
   * `DailyNotFoundError` for a day to come.
   */
  forDay(day: string | undefined, viewerId: string | null): DailyWeek {
    const { dailies } = this.#deps;
    const { day: open, nextAt } = dailies.forDay(day);
    const today = dailies.today();
    return {
      today,
      nextAt,
      firstDay: dailies.firstDay(),
      days: weekOf(open).map((d) => {
        if (d > today) return { day: d, level: dailyLevel(d), puzzles: [] };
        const { live, puzzles } = dailies.forDay(d);
        return {
          day: d,
          level: puzzles[0].level,
          puzzles: puzzles.map((p) => ({ ...p, ...this.#standing(p.puzzleId, live, viewerId) })),
        };
      }),
    };
  }

  #standing(puzzleId: string | null, live: boolean, viewerId: string | null) {
    const { attempts, leaderboards, progress, puzzles } = this.#deps;
    const puzzle = puzzleId === null ? null : puzzles.get(puzzleId);
    if (puzzleId === null || puzzle === null) {
      return { solvers: 0, fastestMs: null, clues: null, attempt: null, progress: null };
    }
    const board = leaderboards.forPuzzle(puzzleId, null, 1);
    const attempt = viewerId === null ? null : attempts.get(viewerId, puzzleId);
    // The clock starts with the clues, so today's stay back until the player starts it.
    const open = !live || attempt !== null;
    const saved = viewerId === null || !open ? null : progress.get(viewerId, puzzleId);
    return {
      solvers: board.total,
      fastestMs: board.entries[0]?.timeMs ?? null,
      clues: open ? serializePuzzle(puzzle.puzzle).clues : null,
      attempt,
      progress: saved && {
        solved: saved.solved,
        elapsedMs: saved.elapsedMs,
        edges: saved.edges,
        late: saved.solved && !attempt?.attempt.finishedAt,
      },
    };
  }
}
