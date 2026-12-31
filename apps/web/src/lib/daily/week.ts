import { levelName } from "../puzzles/source.ts";
import type { DailyWeek } from "./api.ts";
import { addDays, weekdayDate } from "./days.ts";
import type { PageStatus } from "./view.ts";

// Moving through the book of dailies on Today (PRD FR-22). The open day is kept in the address as
// `?day=`; without it the book is open at today, and moves on at 00:00 UTC.

/** Today, open at a day. */
export function bookPath(day: string, today: string): string {
  return day === today ? "/" : `/?day=${day}`;
}

/** Whether the book has a page for `day`: from the first day with dailies up to today. */
export function hasPage(week: Pick<DailyWeek, "today" | "firstDay">, day: string): boolean {
  return day >= week.firstDay && day <= week.today;
}

/**
 * The day to open for `?day=` (null without it), given the week that is loaded:
 * - `open`: that day, which this week has.
 * - `load`: it is in another week.
 * - `today`: the book has no such page, so open today instead.
 */
export function dayToOpen(
  week: DailyWeek,
  asked: string | null,
): { readonly kind: "open"; readonly day: string } | { readonly kind: "load" | "today" } {
  const day = asked ?? week.today;
  if (asked !== null && !hasPage(week, day)) return { kind: "today" };
  return week.days.some((d) => d.day === day) ? { kind: "open", day } : { kind: "load" };
}

/** The pages before and after `day`; null at the ends of the book. */
export function neighbours(week: DailyWeek, day: string) {
  const [back, next] = [addDays(day, -1), addDays(day, 1)];
  return {
    back: hasPage(week, back) ? back : null,
    next: hasPage(week, next) ? next : null,
  };
}

/** Today's puzzles in the week, or none when it is an earlier week: what `dailyRefreshDue` needs. */
export function todaysPuzzles(week: DailyWeek): DailyWeek["days"][number]["puzzles"] {
  return week.days.find((d) => d.day === week.today)?.puzzles ?? [];
}

/**
 * What a screen reader calls a day's tab: "Monday 28 December, Easy", then for a player what its
 * marks show: ", 1 of 2 solved".
 */
export function tabLabel(
  day: DailyWeek["days"][number],
  marks: readonly PageStatus["kind"][],
): string {
  const name = `${weekdayDate(day.day, false, true)}, ${levelName(day.level)}`;
  const solved = marks.filter((m) => m === "solved" || m === "late").length;
  return marks.length === 0 ? name : `${name}, ${solved} of ${marks.length} solved`;
}

/**
 * How many days in a row up to today the streak line draws a seal for: the run at the end of
 * `week` (oldest first, the last one today), where today only counts once it is solved.
 */
export function sealsInARow(week: readonly { readonly finished: boolean }[]): number {
  const past = week.at(-1)?.finished ? week : week.slice(0, -1);
  const gap = past.findLastIndex((d) => !d.finished);
  return past.length - 1 - gap;
}
