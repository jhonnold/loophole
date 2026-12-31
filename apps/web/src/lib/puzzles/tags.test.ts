import { describe, expect, test } from "bun:test";
import {
  blankSizes,
  choiceFrom,
  choicePath,
  guestChoice,
  pageCount,
  spreadAt,
  squaresOn,
  tagsFor,
  toggleTag,
} from "./tags.ts";

const read = (query: string) => choiceFrom(new URLSearchParams(query));

describe("the choice in the address", () => {
  test("is read and written back", () => {
    const query = "kind=daily&status=solved&size=5-7&level=easy&page=3";
    expect(read(query)).toEqual({
      kind: "daily",
      status: "solved",
      size: "5-7",
      level: "easy",
      page: 2,
    });
    expect(choicePath(read(query))).toBe(`/puzzles?${query}`);
    expect(choicePath(read(""))).toBe("/puzzles");
  });

  test("leaves out what the page doesn't offer", () => {
    expect(read("kind=x&status=&size=1-2&level=expert&page=-4&source=builtin")).toEqual({
      page: 0,
    });
    for (const page of ["0", "1", "1.5", "two"]) expect(read(`page=${page}`).page).toBe(0);
  });

  test("loses for a guest what needs an account", () => {
    const query = (from: string) => choicePath(guestChoice(read(from)));
    expect(query("kind=mine&status=solved&level=easy&page=2")).toBe("/puzzles?level=easy&page=2");
    expect(query("kind=daily&size=5-7")).toBe("/puzzles?kind=daily&size=5-7");
  });

  test("an old link to player-made puzzles opens that tag", () => {
    expect(choicePath(read("source=submitted&size=8-15"))).toBe("/puzzles?kind=players&size=8-15");
  });
});

describe("tags", () => {
  const labels = (signedIn: boolean, wide: boolean) => tagsFor(signedIn, wide).map((t) => t.label);

  test("come group by group when wide, and the most used first on a phone", () => {
    expect(labels(true, true).slice(0, 6)).toEqual([
      "Daily",
      "Player-made",
      "Made by you",
      "In progress",
      "Not started",
      "Solved",
    ]);
    expect(labels(true, false).slice(0, 3)).toEqual(["Daily", "In progress", "Solved"]);
  });

  test("a guest gets only those that need no account", () => {
    const guest = ["Daily", "Player-made", "5 to 7", "8 to 15", "16 to 30", "Over 30"];
    expect(labels(false, true)).toEqual(guest);
    expect(labels(false, false)).toEqual(guest);
  });

  test("pressing one replaces its group's, presses it off again, and opens the first page", () => {
    const [daily, players] = tagsFor(true, true);
    const from = read("kind=daily&size=5-7&page=4");
    expect(choicePath(toggleTag(from, players))).toBe("/puzzles?kind=players&size=5-7");
    expect(choicePath(toggleTag(from, daily))).toBe("/puzzles?size=5-7");
  });
});

test("the blank square offers the sizes that fit, and hides under a kind or status", () => {
  const sizes = (query: string) => blankSizes(read(query), [5, 7, 10, 15]);
  expect(sizes("level=hard")).toEqual([5, 7, 10, 15]);
  expect(sizes("size=5-7")).toEqual([5, 7]);
  expect(sizes("size=8-15")).toEqual([10, 15]);
  expect(sizes("size=16-30")).toEqual([]);
  expect(sizes("kind=daily")).toEqual([]);
  expect(sizes("status=solved&size=5-7")).toEqual([]);
});

describe("pages", () => {
  test("a phone's first page has the blank square and five puzzles, then six to a page", () => {
    expect(spreadAt(0, false, true)).toEqual({ first: 0, count: 1, offset: 0, limit: 5 });
    expect(spreadAt(1, false, true)).toEqual({ first: 1, count: 1, offset: 5, limit: 6 });
    expect(spreadAt(1, false, false)).toEqual({ first: 1, count: 1, offset: 6, limit: 6 });
  });

  test("a wide book opens at the pair that holds the page", () => {
    expect(spreadAt(1, true, true)).toEqual({ first: 0, count: 2, offset: 0, limit: 11 });
    expect(spreadAt(3, true, true)).toEqual({ first: 2, count: 2, offset: 11, limit: 12 });
    expect(spreadAt(2, true, false)).toEqual({ first: 2, count: 2, offset: 12, limit: 12 });
  });

  test("the blank square takes the first place, so only the first page has a puzzle fewer", () => {
    const items = Array.from({ length: 12 }, (_, n) => n);
    expect(squaresOn(items.slice(0, 11), { first: 0 }, true, 0)).toEqual([null, 0, 1, 2, 3, 4]);
    expect(squaresOn(items.slice(0, 11), { first: 0 }, true, 1)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(squaresOn(items, { first: 2 }, true, 1)).toEqual([6, 7, 8, 9, 10, 11]);
    expect(squaresOn(items, { first: 0 }, false, 0)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("are counted with the blank square", () => {
    expect([0, 5, 6, 11, 12].map((n) => pageCount(n, true))).toEqual([1, 1, 2, 2, 3]);
    expect([0, 6, 7].map((n) => pageCount(n, false))).toEqual([1, 1, 2]);
  });
});
