import type { Schemas } from "@loophole/api-client";
import type { Page } from "@playwright/test";

// A stand-in for the puzzle library (`GET /api/puzzles`), so `bun run test:e2e` can show the
// Puzzles page with no server. It filters and pages like the API: newest first, the size by the
// larger side, status only for a logged-in player (401 for a guest).

type Entry = Schemas["PuzzleSummary"];

const NAMES = ["tsuru", "inkwell", "kuroneko", null, "loop_de_loop"];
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
const LEVELS = ["easy", "medium", "hard"] as const;

/** The built-in puzzles as the API lists them, then 40 more, newest first. */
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
      daily: null,
      progress: null,
    };
  }),
  ...(
    [
      ["tiny-5", 5, "hard"],
      ["small-7", 7, "hard"],
      ["medium-10", 10, "hard"],
      ["large-20", 20, "easy"],
      ["big-30", 30, "easy"],
      ["huge-40", 40, "easy"],
      ["giant-100", 100, "easy"],
    ] as const
  ).map(
    ([id, size, level], i): Entry => ({
      id,
      width: size,
      height: size,
      clues: ".".repeat(size * size),
      origin: "generated",
      source: "builtin",
      level,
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
  /** A logged-in player's progress by puzzle id; status filters and `progress` use it. */
  readonly progress?: Record<string, { solved: boolean; elapsedMs: number }>;
  /** Whether the player is logged in (status needs it). */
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
      if (status !== null && !options.user) {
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
          options.user && progress[e.id] ? { edges: "", late: false, ...progress[e.id] } : null,
      })).filter((e) => {
        const side = Math.max(e.width, e.height);
        if (bucket && (side < bucket[0] || side > bucket[1])) return false;
        if (q.has("level") && e.level !== q.get("level")) return false;
        if (q.has("source") && e.source !== q.get("source")) return false;
        if (status === "solved") return e.progress?.solved === true;
        if (status === "in-progress") return e.progress !== null && !e.progress.solved;
        if (status === "not-started") return e.progress === null;
        return true;
      });
      const offset = Number(q.get("offset") ?? 0);
      const limit = Number(q.get("limit") ?? 20);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: matching.slice(offset, offset + limit),
          total: matching.length,
          levels: { easy: 0, medium: 0, hard: 0 },
        }),
      });
    },
  );
  return queries;
}
