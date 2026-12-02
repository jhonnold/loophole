import type { Schemas } from "@loophole/api-client";
import { decodeEdges, EdgeState, findHint, parsePuzzle, type Step } from "@loophole/core";
import type { Page, Route } from "@playwright/test";
import { FIXTURES } from "../src/lib/puzzles/fixtures.ts";
import { FIXTURE_SOLUTIONS } from "../src/lib/test-support/solutions.ts";

// A stand-in for the daily puzzle API, so the guest end-to-end tests (`bun run test:e2e`, no
// server) can open daily puzzles, ranked attempts and leaderboards. Today's 7×7 daily is the
// small-7 fixture under the id below; the other sizes aren't ready.

export const DAILY_ID = "e2e-daily-7";
export const TODAY = new Date().toISOString().slice(0, 10);

const small7 = FIXTURES.find((f) => f.id === "small-7");
if (small7 === undefined) throw new Error("small-7 fixture missing");
const small7Puzzle = parsePuzzle(small7.wire);
const small7Text = FIXTURE_SOLUTIONS["small-7"];
if (small7Text === undefined) throw new Error("small-7 solution missing");
const small7Solution = decodeEdges(small7Puzzle.grid, small7Text);

export const USER: Schemas["User"] = {
  id: "u1",
  email: "ann@example.com",
  emailVerified: true,
  hasPassword: true,
  isAdmin: false,
  createdAt: "2026-10-01T00:00:00.000Z",
};

export function attempt(changes: Partial<Schemas["Attempt"]> = {}): Schemas["Attempt"] {
  return {
    puzzleId: DAILY_ID,
    day: TODAY,
    area: 49,
    level: "hard",
    status: "playing",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    elapsedMs: 0,
    assisted: false,
    ranked: false,
    rank: null,
    ...changes,
  };
}

/** The Solved artboard's board: the top three, a gap, then the player and their neighbours. */
export const BOARD: Schemas["Leaderboard"] = {
  area: 49,
  level: "hard",
  total: 480,
  entries: [
    { rank: 1, name: "kuroneko", timeMs: 72_000, me: false },
    { rank: 2, name: "tsuru", timeMs: 79_000, me: false },
    { rank: 3, name: "inkwell", timeMs: 86_000, me: false },
    { rank: 213, name: null, timeMs: 197_000, me: false },
    { rank: 214, name: null, timeMs: 198_000, me: true },
    { rank: 215, name: "loop_de_loop", timeMs: 201_000, me: false },
  ],
  me: { rank: 214, name: null, timeMs: 198_000, me: true },
};

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: status < 400 ? "application/json" : "application/problem+json",
    body: JSON.stringify(body),
  });

export interface MockOptions {
  /** Log in as `USER`; a guest otherwise. */
  readonly user?: boolean;
  /** The player's attempt at today's 7×7, as the server first reports it. */
  readonly attempt?: Schemas["Attempt"] | null;
  /** The saved board on the daily, in the edge-state encoding. */
  readonly progress?: string;
  /** What finishing the attempt answers. */
  readonly finished?: Schemas["Attempt"];
  /** The player has today's 7×7 unfinished, so it is listed under "Continue". */
  readonly inProgress?: boolean;
  /**
   * The account's unsolved puzzles, newest first, in place of today's 7×7 (`inProgress`). The list
   * is live: DELETE on a puzzle's progress takes it out.
   */
  readonly progressList?: Schemas["ProgressSummary"][];
  /** The day the daily API serves; a test changes `current` to make the next day's set come out. */
  readonly day?: { current: string };
  /** Starting the attempt is refused with a 409 because the day has ended (and the set says so). */
  readonly endsOnStart?: boolean;
}

/** A saved, unsolved puzzle as the progress list sends it. */
export function unsolved(
  puzzleId: string,
  size: number,
  level: Schemas["Level"],
  elapsedMs: number,
  daily: { day: string; size: number } | null = null,
): Schemas["ProgressSummary"] {
  return {
    puzzleId,
    width: size,
    height: size,
    source: "generated",
    level,
    daily,
    elapsedMs,
    assisted: false,
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

/** The InProgress artboard's seven puzzles, newest first (a fresh copy: the mock changes it). */
export function inProgressList(): Schemas["ProgressSummary"][] {
  return [
    unsolved("p10", 10, "hard", 750_000),
    unsolved("d28", 7, "hard", 291_000, { day: "2026-11-28", size: 7 }),
    unsolved("p5", 5, "easy", 65_000),
    unsolved("p15", 15, "medium", 1_334_000),
    unsolved("d26", 20, "hard", 1_900_000, { day: "2026-11-26", size: 20 }),
    unsolved("p7", 7, "hard", 48_000),
    unsolved("p10e", 10, "easy", 182_000),
  ];
}

/** The UTC day after `day` (`YYYY-MM-DD`). */
export function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** Answers the daily API (and the session and progress routes it needs) from fixed data. */
export async function mockDailyApi(page: Page, options: MockOptions = {}) {
  let current = options.attempt ?? null;
  // The saved board on the daily: PUT replaces it and DELETE (Start over, or a ranked start) drops it.
  let stored = options.progress === undefined ? null : { edges: options.progress, solved: true };
  await page.route("**/api/session", (route) => json(route, { user: options.user ? USER : null }));
  // The day the set is for; a test moves it on to show the next day's set.
  const served = options.day ?? { current: TODAY };
  let ended = false;
  await page.route("**/api/daily*", (route) =>
    json(route, {
      day: served.current,
      live: !ended,
      nextAt: `${dayAfter(served.current)}T00:00:00.000Z`,
      puzzles: [
        { size: 7, level: "hard", puzzleId: DAILY_ID },
        { size: 10, level: "hard", puzzleId: null },
        { size: 20, level: "hard", puzzleId: null },
        { size: 40, level: "hard", puzzleId: null },
      ],
    }),
  );
  await page.route(`**/api/puzzles/${DAILY_ID}`, (route) =>
    json(route, {
      id: DAILY_ID,
      puzzle: small7?.wire,
      origin: "generated",
      level: "hard",
      createdAt: `${TODAY}T00:00:00.000Z`,
    }),
  );
  await page.route(`**/api/leaderboards/**`, (route) => json(route, BOARD));
  await page.route("**/api/users/u1/daily", (route) =>
    json(route, {
      day: TODAY,
      streak: 12,
      week: [6, 5, 4, 3, 2, 1, 0].map((back) => ({
        day: new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10),
        finished: back > 0,
      })),
      attempts: current === null ? [] : [current],
      bests: [{ area: 49, level: "hard", timeMs: 171_000 }],
    }),
  );
  await page.route(`**/api/users/u1/attempts/${DAILY_ID}`, (route) => {
    if (route.request().method() === "POST") {
      if (options.endsOnStart) {
        ended = true;
        return json(
          route,
          { title: "The day has ended", status: 409, detail: "That day is over." },
          409,
        );
      }
      current = attempt();
    }
    return json(route, { attempt: current });
  });
  // The hint for today's 7×7, worked out from its solution as the app's own hints are.
  await page.route(`**/api/puzzles/${DAILY_ID}/hint`, (route) => {
    const { edges } = route.request().postDataJSON() as { edges: string };
    const hint = findHint(small7Puzzle, small7Solution, decodeEdges(small7Puzzle.grid, edges));
    if (hint.kind !== "step") throw new Error(`expected a step, got ${hint.kind}`);
    const wireStep = (s: Step): Schemas["HintStep"] => ({
      rule: s.rule,
      cells: [...s.cells],
      dots: [...s.dots],
      changes: s.changes.map((c) => ({
        edge: c.edge,
        state: c.state === EdgeState.Line ? "line" : "cross",
      })),
    });
    return json(route, { kind: "step", ...wireStep(hint.step), before: hint.before.map(wireStep) });
  });
  await page.route(`**/api/users/u1/attempts/${DAILY_ID}/finish`, (route) => {
    current = options.finished ?? attempt({ status: "finished", ranked: true, rank: 1 });
    return json(route, { attempt: current });
  });
  const unsolved: Schemas["ProgressSummary"][] =
    options.progressList ??
    (options.inProgress
      ? [
          {
            puzzleId: DAILY_ID,
            width: 7,
            height: 7,
            source: "generated",
            level: "hard",
            daily: { day: TODAY, size: 7 },
            elapsedMs: 30_000,
            assisted: false,
            updatedAt: new Date().toISOString(),
          },
        ]
      : []);
  await page.route("**/api/users/u1/progress*", (route) => {
    const query = new URL(route.request().url()).searchParams;
    const offset = Number(query.get("offset") ?? 0);
    const limit = Number(query.get("limit") ?? 20);
    return json(route, { items: unsolved.slice(offset, offset + limit), total: unsolved.length });
  });
  // Any other puzzle's saved board: none, and a DELETE takes it off the list.
  await page.route("**/api/users/u1/progress/*", async (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").at(-1) ?? "");
    if (route.request().method() === "DELETE") {
      const i = unsolved.findIndex((p) => p.puzzleId === id);
      if (i >= 0) unsolved.splice(i, 1);
      return route.fulfill({ status: 204 });
    }
    return json(route, { progress: null });
  });
  await page.route(`**/api/users/u1/progress/${DAILY_ID}`, async (route) => {
    const request = route.request();
    if (request.method() === "DELETE") {
      stored = null;
      return route.fulfill({ status: 204 });
    }
    if (request.method() === "PUT") {
      const body = request.postDataJSON() as { edges: string; elapsedMs: number };
      stored = { edges: body.edges, solved: false };
      const progress = {
        puzzleId: DAILY_ID,
        edges: body.edges,
        elapsedMs: body.elapsedMs,
        solved: false,
        assisted: false,
        version: 2,
        updatedAt: new Date().toISOString(),
      };
      return json(route, { progress, accepted: true });
    }
    if (stored === null) return json(route, { progress: null });
    return json(route, {
      progress: {
        puzzleId: DAILY_ID,
        edges: stored.edges,
        elapsedMs: 198_000,
        solved: stored.solved,
        assisted: false,
        version: 1,
        updatedAt: new Date().toISOString(),
      },
    });
  });
}
