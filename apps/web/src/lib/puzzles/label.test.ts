import { describe, expect, test } from "bun:test";
import type { Schemas } from "@loophole/api-client";
import { progressLabel, puzzleHref, squareLine } from "./label.ts";

const saved = (changes: Partial<Schemas["ProgressSummary"]> = {}): Schemas["ProgressSummary"] => ({
  puzzleId: "p1",
  width: 10,
  height: 10,
  clues: ".".repeat(100),
  edges: "0".repeat(220),
  source: "generated",
  level: "hard",
  daily: null,
  elapsedMs: 750_000,
  assisted: false,
  updatedAt: "2026-12-01T10:00:00.000Z",
  ...changes,
});

const entry = (changes: Partial<Schemas["PuzzleSummary"]> = {}): Schemas["PuzzleSummary"] => ({
  id: "p1",
  width: 12,
  height: 12,
  clues: ".".repeat(144),
  origin: "submitted",
  source: "submitted",
  level: "hard",
  createdAt: "2026-11-30T18:00:00.000Z",
  creatorName: "tsuru",
  daily: null,
  progress: null,
  ...changes,
});

describe("progressLabel", () => {
  test("practice puzzles name their level and size (HomeV2 artboard)", () => {
    expect(progressLabel(saved())).toBe("Practice · Hard 10×10");
    expect(progressLabel(saved({ width: 5, height: 5, level: "easy", source: "builtin" }))).toBe(
      "Practice · Easy 5×5",
    );
  });

  test("a daily names its day and size class", () => {
    const daily = saved({ width: 7, height: 7, daily: { day: "2026-11-28", size: 7 } });
    expect(progressLabel(daily)).toBe("Daily · 28 Nov · Small 7×7");
    expect(progressLabel(saved({ daily: { day: "2026-11-26", size: 10 } }))).toBe(
      "Daily · 26 Nov · Regular 10×10",
    );
    // A size class without a name doesn't say its size twice.
    const unnamed = saved({ width: 15, height: 15, daily: { day: "2026-11-26", size: 15 } });
    expect(progressLabel(unnamed)).toBe("Daily · 26 Nov · 15×15");
  });

  test("a player's puzzle names the level it was rated at", () => {
    const made = saved({ source: "submitted", level: "medium", width: 8, height: 12 });
    expect(progressLabel(made)).toBe("Player-made · Medium 8×12");
  });
});

test("puzzleHref opens a daily on its own page and anything else on the play page", () => {
  expect(puzzleHref("a b", null)).toBe("/play/a%20b");
  expect(puzzleHref("p1", { day: "2026-11-28", size: 7 })).toBe("/daily/2026-11-28/7");
});

test("squareLine says who made a puzzle, and the time while it is in progress", () => {
  const playing = { solved: false, elapsedMs: 750_000 };
  const made = entry({ creatorName: "tsuru" });
  expect(squareLine(made, null, "ann")).toBe("by tsuru");
  expect(squareLine(made, playing, "tsuru")).toBe("by you, 12:30");
  expect(squareLine(entry({ creatorName: null }), null, null)).toBe("Anonymous");
  const plain = entry({ source: "generated", creatorName: null });
  expect(squareLine(plain, null, null)).toBe("");
  expect(squareLine(plain, playing, null)).toBe("12:30");
  const daily = { ...plain, daily: { day: "2026-12-29", size: 5 } };
  expect(squareLine(daily, { solved: true, elapsedMs: 29_000 }, null)).toBe("Daily, 29 Dec");
});
