import type { Schemas } from "@loophole/api-client";
import { encodeEdges, LEVELS } from "@loophole/core";
import type { Page } from "@playwright/test";
import { FIXTURES } from "../src/lib/puzzles/fixtures.ts";

// A stand-in for the puzzle library (`GET /api/puzzles`), so `bun run test:e2e` can show the
// Puzzles page with no server. It filters, counts and pages like the API: newest first, the size by
// the larger side, status and `kind=mine` only for a logged-in player (401 for a guest).

type Entry = Schemas["PuzzleSummary"];

const NAMES = ["tsuru", "inkwell", "kuroneko", null, "ann"];
const SIZES: [number, number][] = [
  [12, 12],
  [10, 10],
  [15, 15],
  [8, 12],
  [20, 20],
  [25, 25],
  [6, 6],
  [40, 40],
];

/** 40 made-up puzzles without clues, newest first, one of them a daily, then the built-in ones. */
export const LIBRARY: Entry[] = [
  ...Array.from({ length: 40 }, (_, i): Entry => {
    const [width, height] = SIZES[i % SIZES.length];
    const submitted = i % 3 !== 2;
    return {
      id: `lib-${i + 1}`,
      width,
      height,
      clues: ".".repeat(width * height),
      origin: submitted ? "submitted" : "generated",
      source: submitted ? "submitted" : "generated",
      level: submitted ? "hard" : LEVELS[Math.floor(i / 3) % 3],
      createdAt: new Date(Date.UTC(2026, 10, 30, 12) - i * 3_600_000).toISOString(),
      creatorName: submitted ? NAMES[i % NAMES.length] : null,
      daily: i === 5 ? { day: "2026-11-29", size: 10 } : null,
      progress: null,
    };
  }),
  ...FIXTURES.map(
    ({ id, wire }, i): Entry => ({
      id,
      width: wire.width,
      height: wire.height,
      clues: wire.clues,
      origin: "generated",
      source: "builtin",
      level: wire.width < 20 ? "hard" : "easy",
      createdAt: new Date(Date.UTC(2026, 9, 25) - i).toISOString(),
      creatorName: null,
      daily: null,
      progress: null,
    }),
  ),
];

const BUCKETS: Record<string, [number, number]> = {
  "5-7": [1, 7],
  "8-15": [8, 15],
  "16-30": [16, 30],
  "31-100": [31, 100],
};

export interface LibraryMockOptions {
  /** The logged-in player's progress by puzzle id, on an empty board unless `edges` says more. */
  readonly progress?: Record<string, Partial<NonNullable<Entry["progress"]>>>;
  /** Whether the player is logged in, as "ann". */
  readonly user?: boolean;
}

/** Answers `GET /api/puzzles` from `LIBRARY`, and records each query it was asked. */
export async function mockLibraryApi(page: Page, options: LibraryMockOptions = {}) {
  const queries: string[] = [];
  const progress = options.progress ?? {};
  await page.route(
    (url) => url.pathname === "/api/puzzles",
    (route) => {
      const url = new URL(route.request().url());
      queries.push(url.search);
      const q = url.searchParams;
      const status = q.get("status");
      const kind = q.get("kind");
      if ((status !== null || kind === "mine") && !options.user) {
        return route.fulfill({
          status: 401,
          contentType: "application/problem+json",
          body: JSON.stringify({ title: "Log in to filter by status.", status: 401 }),
        });
      }
      const bucket = BUCKETS[q.get("size") ?? ""];
      const matching = LIBRARY.map((e) => ({
        ...e,
        progress:
          options.user && progress[e.id]
            ? {
                edges: encodeEdges(new Uint8Array(2 * e.width * e.height + e.width + e.height)),
                elapsedMs: 0,
                solved: false,
                late: false,
                ...progress[e.id],
              }
            : null,
      })).filter((e) => {
        const side = Math.max(e.width, e.height);
        if (bucket && (side < bucket[0] || side > bucket[1])) return false;
        if (kind === "daily" && e.daily === null) return false;
        if (kind === "players" && e.source !== "submitted") return false;
        if (kind === "mine" && e.creatorName !== "ann") return false;
        if (status === "solved") return e.progress?.solved === true;
        if (status === "in-progress") return e.progress !== null && !e.progress.solved;
        if (status === "not-started") return e.progress === null;
        return true;
      });
      const levels = Object.fromEntries(
        LEVELS.map((l) => [l, matching.filter((e) => e.level === l).length]),
      );
      const items = matching.filter((e) => !q.has("level") || e.level === q.get("level"));
      const offset = Number(q.get("offset") ?? 0);
      const limit = Number(q.get("limit") ?? 20);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: items.slice(offset, offset + limit),
          total: items.length,
          levels,
        }),
      });
    },
  );
  return queries;
}
