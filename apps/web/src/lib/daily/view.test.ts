import { describe, expect, test } from "bun:test";
import type { AuthState, User } from "../auth/auth.ts";
import type { Attempt, Leaderboard, LeaderboardEntry } from "./api.ts";
import {
  boardRows,
  coverStatus,
  dailyMode,
  dailyNote,
  nextDaily,
  ordinal,
  rowName,
  shareText,
  standing,
} from "./view.ts";

const USER: User = {
  id: "u1",
  username: "ann",
  isAdmin: false,
  createdAt: "2026-10-25T00:00:00.000Z",
};
const player: AuthState = { status: "user", user: USER };

const PLAYING: Attempt = {
  puzzleId: "d1",
  day: "2026-10-25",
  area: 49,
  level: "hard",
  status: "playing",
  startedAt: "2026-10-25T10:00:00.000Z",
  finishedAt: null,
  elapsedMs: 400_000,
  assisted: false,
  ranked: false,
  rank: null,
};
const FINISHED: Attempt = {
  ...PLAYING,
  status: "finished",
  finishedAt: "2026-10-25T10:03:18.000Z",
  elapsedMs: 198_000,
  ranked: true,
  rank: 214,
};

describe("dailyMode", () => {
  test("guests play unranked", () => {
    const base = { live: true, attempt: null, replay: false };
    expect(dailyMode({ ...base, auth: { status: "loading" } })).toEqual({ kind: "loading" });
    expect(dailyMode({ ...base, auth: { status: "guest" } })).toEqual({
      kind: "unranked",
      reason: "guest",
    });
  });

  test("a player gets the ranked start on the daily's day only", () => {
    const base = { auth: player, replay: false };
    expect(dailyMode({ ...base, live: true, attempt: undefined })).toEqual({ kind: "loading" });
    expect(dailyMode({ ...base, live: true, attempt: "error" })).toEqual({ kind: "error" });
    expect(dailyMode({ ...base, live: true, attempt: null })).toEqual({ kind: "gate" });
    expect(dailyMode({ ...base, live: false, attempt: null })).toEqual({
      kind: "unranked",
      reason: "ended",
    });
  });

  test("an attempt is played ranked, then shows the Solved screen, then can be replayed", () => {
    const base = { auth: player, live: false };
    expect(dailyMode({ ...base, attempt: PLAYING, replay: false })).toEqual({
      kind: "ranked",
      attempt: PLAYING,
    });
    expect(dailyMode({ ...base, attempt: FINISHED, replay: false })).toEqual({
      kind: "solved",
      attempt: FINISHED,
    });
    expect(dailyMode({ ...base, attempt: FINISHED, replay: true })).toEqual({
      kind: "unranked",
      reason: "replay",
    });
  });
});

describe("leaderboard rows", () => {
  const entry = (rank: number, me = false, name = "tsuru"): LeaderboardEntry => ({
    rank,
    name,
    timeMs: rank * 1000,
    me,
  });

  test("put a gap wherever ranks jump", () => {
    const rows = boardRows([entry(1), entry(2), entry(3), entry(213), entry(214, true)]);
    expect(rows.map((r) => (r.kind === "gap" ? "…" : r.entry.rank))).toEqual([
      1,
      2,
      3,
      "…",
      213,
      214,
    ]);
    expect(boardRows([entry(5, true)]).map((r) => r.kind)).toEqual(["gap", "entry"]);
    expect(boardRows([])).toEqual([]);
  });

  test("name the viewer You and everyone else by their username", () => {
    expect(rowName(entry(1))).toBe("tsuru");
    expect(rowName(entry(1, true, "kuroneko"))).toBe("You");
  });

  test("say where the player stands", () => {
    const board = (total: number, me: LeaderboardEntry | null = null): Leaderboard => ({
      area: 25,
      level: "easy",
      total,
      entries: [],
      me,
    });
    expect(standing(board(480, entry(214, true)), true)).toEqual({ rank: 214, text: "of 480" });
    expect(standing(board(311), true)).toEqual({ rank: null, text: "311 solved, not you yet" });
    expect(standing(board(311), false).text).toBe("311 solved");
    expect(standing(board(0), true).text).toBe("No ranked solves yet");
  });

  test("ranks are ordinals", () => {
    expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 103, 111, 213].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "10th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "103rd",
      "111th",
      "213th",
    ]);
  });
});

describe("coverStatus", () => {
  test("shows a ranked attempt first, then progress on the device, then new", () => {
    expect(coverStatus({ ready: true, attempt: FINISHED })).toEqual({
      kind: "solved",
      text: "Solved · 03:18",
    });
    expect(coverStatus({ ready: true, attempt: PLAYING }).text).toBe("In progress · ranked");
    expect(coverStatus({ ready: true, progress: { solved: false, elapsedMs: 400_000 } })).toEqual({
      kind: "playing",
      text: "In progress · 06:40",
    });
    expect(coverStatus({ ready: true, progress: null }).text).toBe("New · not started");
    expect(coverStatus({ ready: false }).kind).toBe("missing");
  });
});

test("shareText sums up a finished daily", () => {
  expect(shareText("Small", 7, "25 Oct", FINISHED)).toBe(
    "Loophole daily · Small 7×7 · 25 Oct · 03:18 · #214",
  );
  expect(shareText("Small", 7, "25 Oct", { ...FINISHED, rank: null })).toBe(
    "Loophole daily · Small 7×7 · 25 Oct · 03:18",
  );
});

describe("Home's next daily", () => {
  const covers = [
    { size: 7, puzzleId: "a" },
    { size: 10, puzzleId: "b" },
    { size: 20, puzzleId: null },
    { size: 40, puzzleId: "d" },
  ];
  const solved = { kind: "solved", text: "" } as const;
  const playing = { kind: "playing", text: "" } as const;

  test("resumes the first daily in progress, else starts the first ready and unsolved", () => {
    expect(nextDaily(covers, { 7: solved, 10: playing })).toEqual({ size: 10, verb: "Resume" });
    expect(nextDaily(covers, {})).toEqual({ size: 7, verb: "Start" });
    expect(nextDaily(covers, { 7: solved })).toEqual({ size: 10, verb: "Start" });
    expect(nextDaily(covers, { 7: solved, 10: solved })).toEqual({ size: 40, verb: "Start" });
    expect(nextDaily(covers, { 7: solved, 10: solved, 40: solved })).toBeNull();
  });

  test("the note names the level when every daily has the same one", () => {
    expect(dailyNote(["hard", "hard", "hard", "hard"])).toBe("All hard · same for everyone");
    expect(dailyNote(["hard", "medium"])).toBe("Same for everyone");
    expect(dailyNote([])).toBe("Same for everyone");
  });
});
