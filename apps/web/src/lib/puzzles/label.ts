import type { Schemas } from "@loophole/api-client";
import { dailyPath, shortDay, sizeName } from "../daily/days.ts";
import { formatClock } from "../game/timer.ts";
import { levelName } from "./source.ts";

// Words for puzzles in lists (Home's Continue, and Puzzles).

type ProgressSummary = Schemas["ProgressSummary"];
type LibraryEntry = Schemas["PuzzleSummary"];

/**
 * A saved puzzle's name in Continue: "Daily · 28 Nov · Small 7×7" for a daily,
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
