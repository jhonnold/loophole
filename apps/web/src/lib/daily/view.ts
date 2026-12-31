import type { AuthState } from "../auth/auth.ts";
import { formatClock } from "../game/timer.ts";
import type { Attempt, Leaderboard, LeaderboardEntry, WeekPuzzle } from "./api.ts";

/**
 * What a daily puzzle's page shows:
 * - `loading`: who is logged in, or their attempt, isn't known yet.
 * - `error`: the attempt couldn't be read; offer to try again.
 * - `gate`: a player on the daily's day with no attempt yet: offer a ranked start.
 * - `ranked`: their attempt is being played; the ranked clock runs.
 * - `solved`: their attempt is finished: the Solved screen.
 * - `unranked`: plain play, for a guest, an earlier day's daily, or a replay after a ranked solve.
 */
export type DailyMode =
  | { readonly kind: "loading" | "error" | "gate" }
  | { readonly kind: "ranked" | "solved"; readonly attempt: Attempt }
  | { readonly kind: "unranked"; readonly reason: "guest" | "ended" | "replay" };

export interface DailyModeInput {
  readonly auth: AuthState;
  /** The daily is today's. */
  readonly live: boolean;
  /** The player's attempt: null for none, undefined while loading, "error" if it couldn't be read. */
  readonly attempt: Attempt | null | undefined | "error";
  /** The player chose to play a finished daily again, unranked. */
  readonly replay: boolean;
}

export function dailyMode({ auth, live, attempt, replay }: DailyModeInput): DailyMode {
  if (auth.status === "loading") return { kind: "loading" };
  if (auth.status === "guest") return { kind: "unranked", reason: "guest" };
  if (attempt === undefined) return { kind: "loading" };
  if (attempt === "error") return { kind: "error" };
  if (attempt === null) return live ? { kind: "gate" } : { kind: "unranked", reason: "ended" };
  if (attempt.status === "playing") return { kind: "ranked", attempt };
  return replay ? { kind: "unranked", reason: "replay" } : { kind: "solved", attempt };
}

/** A leaderboard's rows, with a gap wherever ranks jump (Solved artboard: 1, 2, 3, …, 213). */
export type BoardRow =
  | { readonly kind: "entry"; readonly entry: LeaderboardEntry }
  | { readonly kind: "gap"; readonly after: number };

export function boardRows(entries: readonly LeaderboardEntry[]): BoardRow[] {
  const rows: BoardRow[] = [];
  let last = 0;
  for (const entry of entries) {
    if (entry.rank > last + 1) rows.push({ kind: "gap", after: last });
    rows.push({ kind: "entry", entry });
    last = entry.rank;
  }
  return rows;
}

/** The name a leaderboard row shows: "You" for the viewer. */
export function rowName(entry: LeaderboardEntry): string {
  return entry.me ? "You" : entry.name;
}

/** "1st", "22nd", "213th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(teen ? undefined : ["th", "st", "nd", "rd"][n % 10]) ?? "th"}`;
}

/**
 * Where the player stands on a board (Standings artboards): their rank and "of 480", or no rank and
 * how many others solved it.
 */
export function standing(
  board: Leaderboard,
  loggedIn: boolean,
): { readonly rank: number | null; readonly text: string } {
  if (board.me !== null) return { rank: board.me.rank, text: `of ${board.total}` };
  if (board.total === 0) return { rank: null, text: "No ranked solves yet" };
  return { rank: null, text: `${board.total} solved${loggedIn ? ", not you yet" : ""}` };
}

/** A saved board, from this device or the account. */
export interface SavedBoard {
  readonly edges: string;
  readonly elapsedMs: number;
  readonly solved: boolean;
}

/**
 * Where a daily puzzle stands for the player, as its page in the book and its mark on the day's
 * tab show it:
 * - `new`: today's, not opened yet, so its clues stay hidden.
 * - `playing`: started, ranked or not.
 * - `solved`: solved, with the red seal.
 * - `late`: solved unranked after its day, with the grey seal.
 * - `missed`: an earlier day's, never started.
 * - `missing`: there is no puzzle (yet).
 */
export interface PageStatus {
  readonly kind: "new" | "playing" | "solved" | "late" | "missed" | "missing";
  /** The words on the band over a board that shows no clues; null when it shows them. */
  readonly band: string | null;
  readonly line: string;
  /** The button's words on a phone and on a wide screen; null for no button. */
  readonly button: { readonly short: string; readonly long: string } | null;
}

export interface PageInput {
  readonly puzzle: Pick<WeekPuzzle, "puzzleId" | "solvers" | "fastestMs" | "attempt">;
  /** The puzzle is today's. */
  readonly live: boolean;
  readonly guest: boolean;
  readonly saved: SavedBoard | null;
  /** How long ago the server measured the attempt, for a clock that still runs. */
  readonly sinceMs?: number;
}

const button = (short: string, long = short) => ({ short, long });

/** What a daily puzzle's page in the book says (Today artboards; the table in `34-layout-one.md`). */
export function pageStatus({ puzzle, live, guest, saved, sinceMs = 0 }: PageInput): PageStatus {
  const { attempt, solvers, fastestMs } = puzzle;
  if (puzzle.puzzleId === null) {
    // An earlier day's puzzle can be gone for good: taken down, or never made.
    return live
      ? { kind: "missing", band: "Being made", line: "Not ready yet.", button: null }
      : { kind: "missing", band: "No puzzle", line: "This one isn't available.", button: null };
  }
  if (attempt?.status === "playing") {
    return {
      kind: "playing",
      band: null,
      line: "Started. The clock is still running.",
      button: button("Carry on", `Carry on from ${formatClock(attempt.elapsedMs + sinceMs)}`),
    };
  }
  if (attempt?.status === "finished") {
    const place = attempt.rank === null ? "unranked" : `${ordinal(attempt.rank)} of ${solvers}`;
    return {
      kind: "solved",
      band: null,
      line: `Solved in ${formatClock(attempt.elapsedMs)}, ${place}.`,
      button: button("See it", "See your solve"),
    };
  }
  // A ranked try starts from an empty board, so what a player saved before it doesn't count.
  if (live && (saved === null || !guest)) {
    return {
      kind: "new",
      band: guest ? "Same for everyone" : "One ranked try",
      line:
        fastestMs === null
          ? "No ranked solves yet."
          : `${solvers} solved it. Fastest ${formatClock(fastestMs)}.`,
      button: button("Open"),
    };
  }
  if (saved === null) {
    return {
      kind: "missed",
      band: null,
      line: guest
        ? "Yours to play any time."
        : "Missed on the day. It no longer counts for rank or streak.",
      button: button("Play it"),
    };
  }
  const time = formatClock(saved.elapsedMs);
  if (!saved.solved) {
    return {
      kind: "playing",
      band: null,
      line: `In progress, ${time}.`,
      button: button("Carry on"),
    };
  }
  // A guest's saves hold no date, so theirs are never called late.
  return {
    kind: guest ? "solved" : "late",
    band: null,
    line: guest ? `Solved in ${time}.` : `Solved later, in ${time}.`,
    button: button("See it", "See your solve"),
  };
}

/** A daily cover's status line (Home artboard). */
export interface CoverStatus {
  readonly kind: "solved" | "playing" | "new" | "missing";
  readonly text: string;
}

export interface CoverInput {
  /** False while the server hasn't generated the puzzle. */
  readonly ready: boolean;
  /** The player's ranked attempt, if any. */
  readonly attempt?: Attempt;
  /** Progress saved on this device or account, for play outside a ranked attempt. */
  readonly progress?: { readonly solved: boolean; readonly elapsedMs: number } | null;
}

export function coverStatus({ ready, attempt, progress }: CoverInput): CoverStatus {
  if (!ready) return { kind: "missing", text: "Not ready yet" };
  if (attempt?.status === "finished") {
    return { kind: "solved", text: `Solved · ${formatClock(attempt.elapsedMs)}` };
  }
  if (attempt?.status === "playing") return { kind: "playing", text: "In progress · ranked" };
  if (progress?.solved)
    return { kind: "solved", text: `Solved · ${formatClock(progress.elapsedMs)}` };
  if (progress)
    return { kind: "playing", text: `In progress · ${formatClock(progress.elapsedMs)}` };
  return { kind: "new", text: "New · not started" };
}

/**
 * Home's button under the covers (HomeV2 artboards): "Resume" the first daily in progress, else
 * "Start" the first one ready and not solved yet, smallest first; null when there is none.
 */
export function nextDaily(
  covers: readonly { readonly size: number; readonly puzzleId: string | null }[],
  statuses: Readonly<Record<number, CoverStatus | undefined>>,
): { readonly size: number; readonly verb: "Resume" | "Start" } | null {
  const ready = covers.filter((c) => c.puzzleId !== null);
  const playing = ready.find((c) => statuses[c.size]?.kind === "playing");
  if (playing !== undefined) return { size: playing.size, verb: "Resume" };
  const fresh = ready.find((c) => statuses[c.size]?.kind !== "solved");
  return fresh === undefined ? null : { size: fresh.size, verb: "Start" };
}

/** The note beside Home's Daily heading: "All hard · same for everyone" when the levels agree. */
export function dailyNote(levels: readonly string[]): string {
  const [first] = levels;
  return first !== undefined && levels.every((l) => l === first)
    ? `All ${first} · same for everyone`
    : "Same for everyone";
}

/** The share text for a finished daily (Solved artboard's share button). */
export function shareText(name: string, size: number, dayLabel: string, attempt: Attempt): string {
  const place = attempt.rank === null ? "" : ` · #${attempt.rank}`;
  return `Loophole daily · ${name} ${size}×${size} · ${dayLabel} · ${formatClock(attempt.elapsedMs)}${place}`;
}

/** What the play screen needs for a ranked attempt (PRD FR-17, FR-25). */
export interface RankedPlay {
  /** The ranked clock when the screen opened, as the server measured it. */
  readonly elapsedMs: number;
  /** Called once the board is solved, with the board and the ranked clock. */
  readonly onsolve: (edges: Uint8Array, elapsedMs: number) => void;
  /** The line on the solved card while the server checks the solve. */
  readonly status: string;
}
