import { describe, expect, test } from "bun:test";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import { storeDaily } from "../test-support/daily.ts";
import { FakeClock, FakeDailyRepository, FakePuzzleRepository } from "../test-support/fakes.ts";
import { DAILY_SIZES, DailyManager, dailyLevel } from "./daily-manager.ts";
import { DailyNotFoundError } from "./errors.ts";
import { PuzzleManager } from "./puzzle-manager.ts";

const MIDNIGHT = Date.UTC(2026, 9, 26);

function setup(now = MIDNIGHT - 1) {
  const clock = new FakeClock(now);
  const repo = new FakeDailyRepository();
  const puzzleRepo = new FakePuzzleRepository();
  const puzzles = new PuzzleManager({ puzzles: puzzleRepo, blobs: new MemoryBlobStore(), clock });
  const manager = new DailyManager({ dailies: repo, puzzles, clock });
  return { clock, repo, puzzles, puzzleRepo, manager };
}

test("dailyLevel: Mon and Tue easy, Wed to Fri medium, Sat and Sun hard (FR-22)", () => {
  // 2026-10-26 is a Monday.
  const week = [26, 27, 28, 29, 30, 31].map((d) => dailyLevel(`2026-10-${d}`));
  expect([...week, dailyLevel("2026-11-01")]).toEqual([
    "easy",
    "easy",
    "medium",
    "medium",
    "medium",
    "hard",
    "hard",
  ]);
});

describe("DailyManager (FR-22)", () => {
  test("today's set has every size class, with null for puzzles not ready", async () => {
    const { repo, puzzles, manager } = setup();
    await storeDaily(repo, puzzles, "2026-10-25", "d5", 5);
    expect(manager.forDay()).toEqual({
      day: "2026-10-25",
      live: true,
      nextAt: MIDNIGHT,
      puzzles: DAILY_SIZES.map((size) => ({
        size,
        level: "hard",
        puzzleId: size === 5 ? "d5" : null,
      })),
    });
  });

  test("switches at 00:00 UTC: tomorrow's puzzle appears and today's stops being live", async () => {
    const { clock, repo, puzzles, manager } = setup();
    await storeDaily(repo, puzzles, "2026-10-25", "today", 5);
    await storeDaily(repo, puzzles, "2026-10-26", "tomorrow", 5);
    expect(manager.byPuzzle("tomorrow")).toBeNull();
    expect(() => manager.forDay("2026-10-26")).toThrow(DailyNotFoundError);
    clock.time = MIDNIGHT;
    expect(manager.today()).toBe("2026-10-26");
    // The stored puzzle's level, hard here, counts before the weekday's; the 10×10 has only that.
    expect(manager.forDay().puzzles).toEqual([
      { size: 5, level: "hard", puzzleId: "tomorrow" },
      { size: 10, level: "easy", puzzleId: null },
    ]);
    expect(manager.forDay("2026-10-25")).toMatchObject({
      live: false,
      nextAt: MIDNIGHT + 86_400_000,
    });
    const yesterday = manager.byPuzzle("today");
    expect(yesterday?.day).toBe("2026-10-25");
    expect(yesterday && manager.isLive(yesterday)).toBe(false);
  });

  test("an earlier day keeps the sizes made for it; today has only the current ones", async () => {
    const { repo, puzzles, manager } = setup();
    for (const day of ["2026-10-24", "2026-10-25"]) {
      for (const size of [7, 10]) await storeDaily(repo, puzzles, day, `${day}-${size}`, size);
    }
    const sizes = (day: string) => manager.forDay(day).puzzles.map((p) => p.size);
    expect(sizes("2026-10-24")).toEqual([7, 10]);
    expect(sizes("2026-10-25")).toEqual([5, 10]);
    // A day from before the site opened has none.
    expect(manager.forDay("2026-01-01").puzzles.every((p) => p.puzzleId === null)).toBe(true);
  });

  test("an unpublished daily and a practice puzzle are not dailies", async () => {
    const { repo, puzzles, manager } = setup();
    await storeDaily(repo, puzzles, "2026-10-25", "d5", 5);
    await puzzles.saveGenerated("practice", {
      puzzle: { v: 1, width: 1, height: 1, clues: "." },
      solution: "1111",
      steps: [],
    });
    expect(manager.byPuzzle("practice")).toBeNull();
    puzzles.unpublish("d5");
    expect(manager.byPuzzle("d5")).toBeNull();
    expect(manager.forDay().puzzles[0].puzzleId).toBeNull();
  });
});
