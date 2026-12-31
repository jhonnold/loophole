import { describe, expect, test } from "bun:test";
import type { DailyWeek } from "./api.ts";
import { bookPath, dayToOpen, neighbours, sealsInARow, tabLabel } from "./week.ts";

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

test("the streak line's seals are the days in a row up to today, or yesterday before it's solved", () => {
  const days = (text: string) => [...text].map((c) => ({ finished: c === "x" }));
  expect(sealsInARow(days("xxxxxx."))).toBe(6);
  expect(sealsInARow(days("xxxxxxx"))).toBe(7);
  expect(sealsInARow(days("x.xx.x."))).toBe(1);
  expect(sealsInARow(days("xxxxx.x"))).toBe(1);
  expect(sealsInARow(days("xxxxx.."))).toBe(0);
  expect(sealsInARow([])).toBe(0);
});
