import type { DailyKey } from "../../domain.ts";

// SQL that every list of library puzzles shares: `p` is the puzzle, `d` its daily row, if any.

/** In the library: published, and for a daily once its day is over (`014_listed_at.sql`). */
export const LISTED = "p.status = 'published' AND p.listed_at <= $now";

export const DAILY_COLUMNS = "d.day AS daily_day, d.size AS daily_size";

export type DailyColumns = { daily_day: string | null; daily_size: number | null };

export function dailyKey(row: DailyColumns): DailyKey | null {
  return row.daily_day === null || row.daily_size === null
    ? null
    : { day: row.daily_day, size: row.daily_size };
}
