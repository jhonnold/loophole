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

/**
 * Whether Today should ask for the week again (at most every 30 s): the server couldn't be reached
 * (`null`), this device's clock says the next day has started, or one of today's puzzles isn't
 * ready yet (a slow or failed generation). `undefined` means the first answer hasn't come back.
 */
export function dailyRefreshDue(week: DailyWeek | null | undefined, now: number): boolean {
  if (week === undefined) return false;
  if (week === null || now >= Date.parse(week.nextAt)) return true;
  const today = week.days.find((d) => d.day === week.today);
  return today?.puzzles.some((p) => p.puzzleId === null) ?? false;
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
