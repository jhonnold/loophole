import { expect, test } from "bun:test";
import type { DailyWeek, WeekPuzzle } from "./api.ts";
import { withBoards } from "./boards.ts";

const EMPTY = "0".repeat(60);
const puzzle = (changes: Partial<WeekPuzzle>): WeekPuzzle => ({
  size: 5,
  level: "easy",
  puzzleId: "p",
  solvers: 0,
  fastestMs: null,
  clues: "clues",
  attempt: null,
  progress: null,
  ...changes,
});
const here = { solved: true, elapsedMs: 9_000, edges: `1${EMPTY.slice(1)}` };
const synced = { solved: false, elapsedMs: 1_000, edges: EMPTY };
const WEEK: DailyWeek = {
  today: "2026-12-30",
  nextAt: "2026-12-31T00:00:00.000Z",
  firstDay: "2026-12-01",
  days: [
    {
      day: "2026-12-29",
      level: "easy",
      puzzles: [
        puzzle({ puzzleId: "both", progress: synced }),
        puzzle({ puzzleId: "server", progress: synced }),
      ],
    },
    {
      day: "2026-12-30",
      level: "easy",
      puzzles: [
        puzzle({ puzzleId: "today", clues: null }),
        puzzle({ puzzleId: "unopened", clues: null }),
        puzzle({ puzzleId: null, clues: null }),
      ],
    },
  ],
};

/** Runs `withBoards` with saves on this device for "both" and "today". */
function run(guest: boolean) {
  return withBoards(WEEK, {
    local: async (id) => (["both", "today"].includes(id) ? here : null),
    clues: async (id) => `clues of ${id}`,
    guest: () => guest,
  });
}

test("this device's board wins over the server's", async () => {
  const { saves } = await run(false);
  expect(Object.keys(saves).sort()).toEqual(["both", "server", "today"]);
  expect(saves.both).toEqual(here);
  expect(saves.server).toEqual(synced);
});

test("only a guest gets clues beyond the server's, for the puzzles started here", async () => {
  const cluesOf = async (guest: boolean) =>
    (await run(guest)).week.days[1].puzzles.map((p) => p.clues);
  expect(await cluesOf(true)).toEqual(["clues of today", null, null]);
  expect(await cluesOf(false)).toEqual([null, null, null]);
});
