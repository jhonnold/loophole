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
  expect(marked("/create")).toEqual(["Create: page"]);
  expect(marked("/leaderboard")).toEqual(["Ranks: page"]);
});

test("daily puzzles, play and the techniques mark Today as their section", () => {
  expect(marked("/daily/2026-12-02/7")).toEqual(["Today: true"]);
  expect(marked("/play/small-7")).toEqual(["Today: true"]);
  expect(marked("/techniques")).toEqual(["Today: true"]);
});

test("pages outside every section mark nothing", () => {
  for (const path of ["/account", "/login", "/admin", "/dailyish", "/creator"]) {
    expect([path, marked(path)]).toEqual([path, []]);
  }
});
