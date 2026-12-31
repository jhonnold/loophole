import { expect, test } from "bun:test";
import { NAV, navCurrent } from "./nav.ts";

/** The label of each item marked on `pathname`, with its `aria-current`. */
const marked = (pathname: string) =>
  NAV.flatMap((item) => {
    const current = navCurrent(item, pathname);
    return current === undefined ? [] : [`${item.label}: ${current}`];
  });

test("an item's own page is the current page", () => {
  expect(marked("/")).toEqual(["Today: page"]);
  expect(marked("/puzzles")).toEqual(["Puzzles: page"]);
  expect(marked("/create")).toEqual(["Create: page"]);
  expect(marked("/techniques")).toEqual(["Learn: page"]);
});

test("daily puzzles, play, the leaderboards and the in-progress list mark Today as their section", () => {
  expect(marked("/daily/2026-12-02/7")).toEqual(["Today: true"]);
  expect(marked("/play/small-7")).toEqual(["Today: true"]);
  expect(marked("/leaderboard")).toEqual(["Today: true"]);
  expect(marked("/in-progress")).toEqual(["Today: true"]);
});

test("the header's items, in order", () => {
  expect(NAV.map((item) => item.label)).toEqual(["Today", "Puzzles", "Learn", "Create"]);
});

test("pages outside every section mark nothing", () => {
  for (const path of ["/account", "/login", "/admin", "/dailyish", "/creator", "/puzzlesx"]) {
    expect([path, marked(path)]).toEqual([path, []]);
  }
});
