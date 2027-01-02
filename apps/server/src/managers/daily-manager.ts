import type { Level } from "@loophole/core";
import type { DailyRecord } from "../domain.ts";
import type { Clock, DailyRepository } from "../ports.ts";
import { addDays, dayStart, utcDay } from "./days.ts";
import { DailyNotFoundError } from "./errors.ts";
import type { PuzzleManager } from "./puzzle-manager.ts";

/** The daily size classes, smallest first: each day has an N×N puzzle of each (PRD FR-22). */
export const DAILY_SIZES: readonly number[] = [5, 10];

/**
 * The level of each weekday's dailies, Sunday first (`Date.getUTCDay`). How to play in the web app
 * says it in words.
 */
const WEEKDAY_LEVELS: readonly Level[] = [
  "hard",
  "easy",
  "easy",
  "medium",
  "medium",
  "medium",
  "hard",
];

/**
 * The level the daily puzzles of `day` are made at, both sizes alike (PRD FR-22): Monday and Tuesday
 * easy, Wednesday to Friday medium, Saturday and Sunday hard.
 */
export function dailyLevel(day: string): Level {
  return WEEKDAY_LEVELS[new Date(dayStart(day)).getUTCDay()];
}

/** A day's daily puzzles. */
export interface DailySet {
  readonly day: string;
  /** The day is today, so its puzzles can be played ranked. */
  readonly live: boolean;
  /** When the next day's puzzles come out: the next 00:00 UTC. */
  readonly nextAt: number;
  /**
   * One per size class, smallest first; `puzzleId` is null while the puzzle isn't ready. `level` is
   * the stored puzzle's, or the day's (`dailyLevel`) while there is none. An earlier day has the
   * sizes that were made for it, which may be ones no longer made.
   */
  readonly puzzles: readonly {
    readonly size: number;
    readonly level: Level;
    readonly puzzleId: string | null;
  }[];
}

export interface DailyManagerDeps {
  readonly dailies: DailyRepository;
  readonly puzzles: PuzzleManager;
  readonly clock: Clock;
}

/**
 * Which puzzles are the daily puzzles (PRD FR-22): one per size class, the same for everyone,
 * switching at 00:00 UTC. The worker makes them ahead of time (`DailyStockManager`); a daily
 * puzzle stays hidden until its day starts.
 */
export class DailyManager {
  readonly #deps: DailyManagerDeps;

  constructor(deps: DailyManagerDeps) {
    this.#deps = deps;
  }

  /** Today's UTC day. */
  today(): string {
    return utcDay(this.#deps.clock.now());
  }

  /** The first day that has a daily puzzle players can see; today when none has. */
  firstDay(): string {
    const today = this.today();
    const first = this.#deps.dailies.firstDay();
    return first === null || first > today ? today : first;
  }

  /** The daily puzzles of `day` (today by default). Throws `DailyNotFoundError` for a day to come. */
  forDay(day = this.today()): DailySet {
    const { dailies, puzzles } = this.#deps;
    const today = this.today();
    if (day > today) throw new DailyNotFoundError("That day's daily puzzles aren't out yet.");
    const live = day === today;
    const rows = new Map(dailies.listDay(day).map((r) => [r.size, r]));
    // An earlier day's puzzles stay playable after the size classes change.
    const sizes = live || rows.size === 0 ? DAILY_SIZES : [...rows.keys()];
    return {
      day,
      live,
      nextAt: dayStart(addDays(today, 1)),
      puzzles: sizes.map((size) => {
        const puzzleId = rows.get(size)?.puzzleId ?? null;
        // An admin may have unpublished a broken daily.
        const record = puzzleId === null ? null : puzzles.get(puzzleId);
        return {
          size,
          level: record?.level ?? dailyLevel(day),
          puzzleId: record === null ? null : puzzleId,
        };
      }),
    };
  }

  /** The daily that a puzzle players can see is, or null when it isn't one. */
  byPuzzle(puzzleId: string): DailyRecord | null {
    if (this.#deps.puzzles.get(puzzleId) === null) return null;
    return this.#deps.dailies.getByPuzzle(puzzleId);
  }

  /** Whether `daily` is today's, so it can be played ranked. */
  isLive(daily: DailyRecord): boolean {
    return daily.day === this.today();
  }
}
