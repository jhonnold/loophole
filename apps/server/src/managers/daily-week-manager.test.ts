import { describe, expect, test } from "bun:test";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import { SMALL_DAILY, storeDaily } from "../test-support/daily.ts";
import {
  FakeAttemptRepository,
  FakeClock,
  FakeDailyRepository,
  FakeProgressRepository,
  FakePuzzleRepository,
} from "../test-support/fakes.ts";
import { AttemptManager } from "./attempt-manager.ts";
import { DailyManager } from "./daily-manager.ts";
import { DailyWeekManager } from "./daily-week-manager.ts";
import { DailyNotFoundError } from "./errors.ts";
import { LeaderboardManager } from "./leaderboard-manager.ts";
import { ProgressManager } from "./progress-manager.ts";
import { PuzzleManager } from "./puzzle-manager.ts";

const SOLVED = SMALL_DAILY.solution;
const ONE_LINE = "100000000000";
const MIDNIGHT = Date.UTC(2026, 9, 26);

/** 2026-10-25, a Sunday, at 22:00 UTC. d24 and d25 end that week, and d26 starts the next. */
async function setup() {
  const clock = new FakeClock(MIDNIGHT - 2 * 60 * 60 * 1000);
  const puzzleRepo = new FakePuzzleRepository();
  const puzzles = new PuzzleManager({ puzzles: puzzleRepo, blobs: new MemoryBlobStore(), clock });
  const repo = new FakeDailyRepository();
  for (const day of ["24", "25", "26"]) {
    await storeDaily(repo, puzzles, `2026-10-${day}`, `d${day}`);
  }
  const attemptRepo = new FakeAttemptRepository();
  const dailies = new DailyManager({ dailies: repo, puzzles, clock });
  const attempts = new AttemptManager({ attempts: attemptRepo, dailies, puzzles, clock });
  const leaderboards = new LeaderboardManager({ attempts: attemptRepo, dailies, puzzles });
  const progress = new ProgressManager({
    progress: new FakeProgressRepository(puzzleRepo),
    puzzles,
    clock,
  });
  const manager = new DailyWeekManager({ dailies, attempts, leaderboards, progress, puzzles });

  const save = (userId: string, puzzleId: string, edges: string) =>
    progress.save(userId, puzzleId, {
      edges,
      elapsedMs: 4200,
      assisted: false,
      baseVersion: null,
      device: "b",
    });
  const solve = async (userId: string, ms: number) => {
    attempts.start(userId, "d25");
    clock.advance(ms);
    await attempts.finish(userId, "d25", { edges: SOLVED, elapsedMs: ms });
  };
  /** The day's 5×5 as `viewer` sees it. */
  const small = (day: string, viewer: string | null = null) =>
    manager.forDay(`2026-10-${day}`, viewer).days.find((d) => d.day.endsWith(day))?.puzzles[0];
  return { clock, attempts, manager, save, solve, small };
}

describe("DailyWeekManager (FR-22)", () => {
  test("today's clues and board come with the player's attempt, and never before it", async () => {
    const { clock, attempts, save, small } = await setup();
    // A board brought in from guest play doesn't open the page.
    save("ann", "d25", ONE_LINE);
    expect(small("25", "ann")).toMatchObject({ clues: null, attempt: null, progress: null });
    attempts.start("ann", "d25");
    expect(small("25", "ann")).toMatchObject({
      clues: "2222",
      attempt: { attempt: { finishedAt: null }, rank: null },
      progress: { edges: ONE_LINE, elapsedMs: 4200, solved: false, late: false },
    });
    // Everyone else still sees it closed, until its day is over.
    expect(small("25", "bob")?.clues).toBeNull();
    expect(small("25")?.clues).toBeNull();
    clock.time = MIDNIGHT;
    expect(small("25")?.clues).toBe("2222");
  });

  test("counts the ranked solves, and marks a board solved without one as late", async () => {
    const { save, solve, small } = await setup();
    await solve("bob", 60_000);
    await solve("ann", 90_000);
    save("ann", "d25", SOLVED);
    save("ann", "d24", SOLVED);
    expect(small("25", "ann")).toMatchObject({
      solvers: 2,
      fastestMs: 60_000,
      attempt: { rank: 2, elapsedMs: 90_000 },
      progress: { solved: true, late: false },
    });
    expect(small("24", "ann")).toMatchObject({
      solvers: 0,
      fastestMs: null,
      attempt: null,
      progress: { solved: true, late: true },
    });
  });

  test("a day to come has a level and no puzzles, and its week can't be asked for", async () => {
    const { clock, manager } = await setup();
    clock.time = MIDNIGHT;
    const week = manager.forDay(undefined, null);
    expect(week.firstDay).toBe("2026-10-24");
    expect(week.days[0]).toMatchObject({ day: "2026-10-26", level: "hard" });
    expect(week.days[1]).toEqual({ day: "2026-10-27", level: "easy", puzzles: [] });
    expect(() => manager.forDay("2026-10-27", null)).toThrow(DailyNotFoundError);
  });
});
