import { describe, expect, test } from "bun:test";
import type { DailyWeek, WeekPuzzle } from "./api.ts";
import { bookPath, dailyRefreshDue, dayToOpen, neighbours, tabLabel } from "./week.ts";

const DAYS = ["28", "29", "30", "31"].map((d) => `2026-12-${d}`);
const WEEK: DailyWeek = {
  today: "2026-12-30",
  nextAt: "2026-12-31T00:00:00.000Z",
  firstDay: "2026-12-20",
  days: [...DAYS, "2027-01-01", "2027-01-02", "2027-01-03"].map((day) => ({
    day,
    level: "easy",
    puzzles: [],
  })),
};
const PUZZLE: WeekPuzzle = {
  size: 5,
  level: "easy",
  puzzleId: "a",
  solvers: 0,
  fastestMs: null,
  clues: null,
  attempt: null,
  progress: null,
};

describe("the open day", () => {
  test("is today without one in the address", () => {
    expect(dayToOpen(WEEK, null)).toEqual({ kind: "open", day: "2026-12-30" });
    expect(bookPath("2026-12-30", WEEK.today)).toBe("/");
    expect(bookPath("2026-12-29", WEEK.today)).toBe("/?day=2026-12-29");
  });

  test("is loaded when it is in another week, today's too", () => {
    expect(dayToOpen(WEEK, "2026-12-28")).toEqual({ kind: "open", day: "2026-12-28" });
    expect(dayToOpen(WEEK, "2026-12-27")).toEqual({ kind: "load" });
    expect(dayToOpen({ ...WEEK, today: "2027-01-04" }, null)).toEqual({ kind: "load" });
  });

  test("falls back to today for a day to come, one before the first, or no day at all", () => {
    for (const asked of ["2026-12-31", "2026-12-19", "soon", ""]) {
      expect(dayToOpen(WEEK, asked)).toEqual({ kind: "today" });
    }
  });
});

test("the turn links stop at the first day and at today", () => {
  expect(neighbours(WEEK, "2026-12-28")).toEqual({ back: "2026-12-27", next: "2026-12-29" });
  expect(neighbours(WEEK, "2026-12-30")).toEqual({ back: "2026-12-29", next: null });
  expect(neighbours(WEEK, "2026-12-20").back).toBeNull();
});

test("a tab says how many of its puzzles a player solved, on the day or later", () => {
  expect(tabLabel(WEEK.days[0], [])).toBe("Monday 28 December, Easy");
  expect(tabLabel(WEEK.days[0], ["solved", "late"])).toBe(
    "Monday 28 December, Easy, 2 of 2 solved",
  );
  expect(tabLabel(WEEK.days[1], ["missed", "playing"])).toBe(
    "Tuesday 29 December, Easy, 0 of 2 solved",
  );
});

test("Today asks again when the server was down, the day is over, or a puzzle isn't ready", () => {
  const before = Date.parse(WEEK.nextAt) - 1;
  /** The week with one puzzle, on `day`. */
  const withPuzzle = (day: string, puzzleId: string | null): DailyWeek => ({
    ...WEEK,
    days: WEEK.days.map((d) => (d.day === day ? { ...d, puzzles: [{ ...PUZZLE, puzzleId }] } : d)),
  });
  expect(dailyRefreshDue(undefined, before)).toBe(false);
  expect(dailyRefreshDue(null, before)).toBe(true);
  expect(dailyRefreshDue(withPuzzle(WEEK.today, "a"), before)).toBe(false);
  expect(dailyRefreshDue(withPuzzle(WEEK.today, "a"), before + 1)).toBe(true);
  expect(dailyRefreshDue(withPuzzle(WEEK.today, null), before)).toBe(true);
  // An earlier day's puzzle can be gone for good.
  expect(dailyRefreshDue(withPuzzle("2026-12-29", null), before)).toBe(false);
});
