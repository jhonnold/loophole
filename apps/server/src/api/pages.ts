import type { Level } from "@loophole/core";
import type { DailyManager } from "../managers/daily-manager.ts";
import { isDay } from "../managers/days.ts";
import type { PuzzleManager } from "../managers/puzzle-manager.ts";

/** What a crawler or a link preview learns about a page that the browser renders. */
export interface PageInfo {
  /** 404 when there is nothing at the address; the web app then says so. */
  readonly status: 200 | 404;
  readonly title: string;
  readonly description?: string;
}

export interface PageDeps {
  readonly puzzles: PuzzleManager;
  readonly dailies: DailyManager;
}

const FOUND: PageInfo = { status: 200, title: "Loophole" };
const MISSING: PageInfo = { status: 404, title: "Loophole" };

/** The web app's pages without a parameter that aren't prerendered: a new one gets a line here. */
const PAGES: ReadonlySet<string> = new Set([
  "/account",
  "/admin",
  "/in-progress",
  "/leaderboard",
  "/login",
  "/reset-password",
  "/settings",
  "/signup",
]);

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

const PLAY = /^\/play\/([^/]+)$/;
const DAILY = /^\/daily\/([^/]+)\/([^/]+)$/;

/**
 * The page at `path` of the web app, which serves one HTML file for all of these (200.html).
 * Puzzles stay out of search results: there is no end to them, and they have hardly any words.
 */
export function pageInfo(path: string, deps: PageDeps): PageInfo {
  if (PAGES.has(path)) return FOUND;
  const id = PLAY.exec(path)?.[1];
  if (id !== undefined) {
    const record = deps.puzzles.get(id);
    if (record === null) return MISSING;
    const { width, height } = record.puzzle.grid;
    return puzzlePage(`${width}×${height} ${record.level} Slitherlink puzzle`, record.level);
  }
  const daily = DAILY.exec(path);
  return daily === null ? MISSING : dailyPage(daily[1], Number(daily[2]), deps.dailies);
}

function dailyPage(day: string, size: number, dailies: DailyManager): PageInfo {
  // The same answer for a day to come as for one that doesn't exist.
  if (!isDay(day) || day > dailies.today()) return MISSING;
  const set = dailies.forDay(day);
  const puzzle = set.puzzles.find((p) => p.size === size);
  // Today's puzzle may not be made yet; an earlier day's never will be.
  if (puzzle === undefined || (puzzle.puzzleId === null && !set.live)) return MISSING;
  return puzzlePage(
    `Daily ${size}×${size} Slitherlink, ${LONG_DATE.format(new Date(day))}`,
    puzzle.level,
  );
}

function puzzlePage(name: string, level: Level): PageInfo {
  return {
    status: 200,
    title: `${name} · Loophole`,
    description: `Play this ${level} Slitherlink puzzle free in your browser. It has exactly one solution.`,
  };
}

/** `html` with what `page` says at the end of its head. None of these pages belongs in search results. */
export function withHead(html: string, page: PageInfo): string {
  const title = escapeHtml(page.title);
  const tags = [
    '<meta name="robots" content="noindex">',
    `<title>${title}</title>`,
    `<meta property="og:title" content="${title}">`,
  ];
  if (page.description !== undefined) {
    const description = escapeHtml(page.description);
    tags.push(
      `<meta name="description" content="${description}">`,
      `<meta property="og:description" content="${description}">`,
    );
  }
  const end = html.indexOf("</head>");
  return `${html.slice(0, end)}${tags.join("\n")}\n${html.slice(end)}`;
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}
