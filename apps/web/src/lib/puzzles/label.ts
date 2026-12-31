import type { Schemas } from "@loophole/api-client";
import { dailyPath, shortDay, sizeName } from "../daily/days.ts";
import type { CoverStatus } from "../daily/view.ts";
import { formatClock } from "../game/timer.ts";
import { levelName } from "./source.ts";

// Words for puzzles in lists (Home v2's Continue, In progress and Puzzles artboards).

type ProgressSummary = Schemas["ProgressSummary"];
type LibraryEntry = Schemas["PuzzleSummary"];

/**
 * A saved puzzle's name in Continue and In progress: "Daily · 28 Nov · Small 7×7" for a daily,
 * "Player-made · Medium 12×12" for a player's puzzle, otherwise "Practice · Hard 10×10".
 */
export function progressLabel(p: ProgressSummary): string {
  const dims = `${p.width}×${p.height}`;
  if (p.daily !== null) {
    const name = sizeName(p.daily.size);
    const size = name === `${p.daily.size}×${p.daily.size}` ? dims : `${name} ${dims}`;
    return `Daily · ${shortDay(p.daily.day)} · ${size}`;
  }
  const kind = p.source === "submitted" ? "Player-made" : "Practice";
  return `${kind} · ${levelName(p.level)} ${dims}`;
}

/** Where a puzzle is played: a daily on its own page, anything else on the play page. */
export function puzzleHref(id: string, daily: ProgressSummary["daily"]): string {
  return daily === null ? `/play/${encodeURIComponent(id)}` : dailyPath(daily.day, daily.size);
}

/**
 * A library card's second line: "Daily · 29 Nov", "Built-in", "Generated · 30 Nov", or for a player's puzzle
 * "Player-made · by tsuru · 30 Nov" ("Anonymous" once the player deleted their account).
 */
export function sourceLine(p: LibraryEntry): string {
  if (p.daily !== null) return `Daily · ${shortDay(p.daily.day)}`;
  const day = shortDay(p.createdAt.slice(0, 10));
  switch (p.source) {
    case "builtin":
      return "Built-in";
    case "generated":
      return `Generated · ${day}`;
    case "submitted":
      return `Player-made · ${p.creatorName === null ? "Anonymous" : `by ${p.creatorName}`} · ${day}`;
  }
}

/**
 * The line under a puzzle's square on Puzzles: where it comes from, then the time so far when it is
 * in progress ("Daily, 29 Dec", "by you, 12:30", "04:51"). Empty for an untouched puzzle that
 * nobody made. `me` is the logged-in player's username.
 */
export function squareLine(
  p: Pick<LibraryEntry, "daily" | "source" | "creatorName">,
  progress: { readonly solved: boolean; readonly elapsedMs: number } | null,
  me: string | null,
): string {
  const parts: string[] = [];
  if (p.daily !== null) parts.push(`Daily, ${shortDay(p.daily.day)}`);
  else if (p.creatorName !== null) parts.push(`by ${p.creatorName === me ? "you" : p.creatorName}`);
  else if (p.source === "submitted") parts.push("Anonymous");
  if (progress !== null && !progress.solved) parts.push(formatClock(progress.elapsedMs));
  return parts.join(", ");
}

/** Boards this big are better on a big screen (Puzzles artboard: a 30×30 says so, a 25×25 not). */
const BIG_SIDE = 30;

/**
 * A library card's status line: "Solved · 00:58", "In progress · 03:40", "New", or
 * "New · best on a big screen" for boards of 30 and up.
 */
export function libraryStatus(
  progress: { readonly solved: boolean; readonly elapsedMs: number } | null,
  width: number,
  height: number,
): CoverStatus {
  if (progress?.solved) {
    return { kind: "solved", text: `Solved · ${formatClock(progress.elapsedMs)}` };
  }
  if (progress)
    return { kind: "playing", text: `In progress · ${formatClock(progress.elapsedMs)}` };
  return {
    kind: "new",
    text: Math.max(width, height) >= BIG_SIDE ? "New · best on a big screen" : "New",
  };
}
