import { expect, test } from "bun:test";
import type { Schemas } from "@loophole/api-client";
import { puzzleHref, squareLine } from "./label.ts";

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
