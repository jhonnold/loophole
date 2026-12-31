import { isLevel, type Level } from "@loophole/core";

// What the Puzzles page shows (PhonePuzzles and WidePuzzles artboards): the tags, the level's tab
// and the page of the book, all kept in the address.

export type SizeRange = "5-7" | "8-15" | "16-30" | "31-100";
export type Status = "not-started" | "in-progress" | "solved";
export type Kind = "daily" | "players" | "mine";

/** What is picked: at most one tag of each group, a level's tab, and a page of the book from 0. */
export interface Choice {
  readonly kind?: Kind;
  readonly status?: Status;
  readonly size?: SizeRange;
  readonly level?: Level;
  readonly page: number;
}

export type TagGroup = "kind" | "status" | "size";

export interface Tag {
  readonly group: TagGroup;
  readonly value: string;
  readonly label: string;
}

const tag = (group: TagGroup, value: string, label: string): Tag => ({ group, value, label });

const DAILY = tag("kind", "daily", "Daily");
const PLAYERS = tag("kind", "players", "Player-made");
const MINE = tag("kind", "mine", "Made by you");
const IN_PROGRESS = tag("status", "in-progress", "In progress");
const NOT_STARTED = tag("status", "not-started", "Not started");
const SOLVED = tag("status", "solved", "Solved");
const SIZES = [
  tag("size", "5-7", "5 to 7"),
  tag("size", "8-15", "8 to 15"),
  tag("size", "16-30", "16 to 30"),
  tag("size", "31-100", "Over 30"),
];

// Wide screens show every tag, group by group. A phone's row scrolls sideways, so the tags used
// most come first.
const WIDE = [DAILY, PLAYERS, MINE, IN_PROGRESS, NOT_STARTED, SOLVED, ...SIZES];
const PHONE = [DAILY, IN_PROGRESS, SOLVED, NOT_STARTED, PLAYERS, MINE, ...SIZES];

/** Whether the server needs to know who is asking before it can filter by a tag. */
const needsLogin = (t: Tag) => t.group === "status" || t === MINE;

/** The tags to offer, in order. A guest has none that need an account. */
export function tagsFor(signedIn: boolean, wide: boolean): Tag[] {
  return (wide ? WIDE : PHONE).filter((t) => signedIn || !needsLogin(t));
}

/** Reads a choice from the address; anything the page doesn't offer is left out. */
export function choiceFrom(params: URLSearchParams): Choice {
  const choice: Record<string, unknown> = {};
  for (const { group, value } of WIDE) {
    if (params.get(group) === value) choice[group] = value;
  }
  // Links to the old library's player-made puzzles.
  if (choice.kind === undefined && params.get("source") === "submitted") choice.kind = "players";
  const level = params.get("level");
  if (isLevel(level)) choice.level = level;
  const page = Number(params.get("page"));
  return { ...choice, page: Number.isInteger(page) && page > 1 ? page - 1 : 0 };
}

/** What a guest sees of a choice: the filters that need an account are left out. */
export function guestChoice({ status: _, kind, ...rest }: Choice): Choice {
  return kind === undefined || kind === "mine" ? rest : { ...rest, kind };
}

/** The address of a choice, with nothing in it for what isn't picked. */
export function choicePath({ page, ...picked }: Choice): string {
  const params = new URLSearchParams();
  for (const name of ["kind", "status", "size", "level"] as const) {
    const value = picked[name];
    if (value !== undefined) params.set(name, value);
  }
  if (page > 0) params.set("page", String(page + 1));
  const query = params.toString();
  return query === "" ? "/puzzles" : `/puzzles?${query}`;
}

/** The choice after pressing a tag: on, or off when it was on. The book opens at its first page. */
export function toggleTag(choice: Choice, { group, value }: Tag): Choice {
  return { ...choice, [group]: choice[group] === value ? undefined : value, page: 0 };
}

/**
 * The sizes the blank square offers to make: those that fit the size tag. None, and so no blank
 * square, under a kind or status tag, since a new puzzle would match neither.
 */
export function blankSizes({ kind, status, size }: Choice, all: readonly number[]): number[] {
  if (kind !== undefined || status !== undefined) return [];
  if (size === undefined) return [...all];
  const [min, max] = size.split("-").map(Number);
  return all.filter((n) => n >= min && n <= max);
}

/** A page of the book holds this many squares: three rows of two on a phone. */
export const PAGE_SQUARES = 6;

export interface Spread {
  /** The first page lying open, from 0. */
  readonly first: number;
  /** How many lie open: one, or two on a wide screen. */
  readonly count: number;
  /** The puzzles on them. */
  readonly offset: number;
  readonly limit: number;
}

/**
 * The pages lying open when the book is opened at `page`, and which puzzles they hold. A wide book
 * shows the pair with `page` in it, so an address opens at the same puzzles on every screen. The
 * blank square, when there is one, takes the first page's first place.
 */
export function spreadAt(page: number, wide: boolean, blank: boolean): Spread {
  const count = wide ? 2 : 1;
  const first = page - (page % count);
  const from = first * PAGE_SQUARES - (blank ? 1 : 0);
  const offset = Math.max(0, from);
  return { first, count, offset, limit: from + count * PAGE_SQUARES - offset };
}

/** What is on the `i`-th page lying open, given the spread's puzzles: null is the blank square. */
export function squaresOn<T>(
  items: readonly T[],
  { first }: Pick<Spread, "first">,
  blank: boolean,
  i: number,
): (T | null)[] {
  const places = blank && first === 0 ? [null, ...items] : items;
  return places.slice(i * PAGE_SQUARES, (i + 1) * PAGE_SQUARES);
}

/** How many pages the book has. An empty one still has its first page. */
export function pageCount(total: number, blank: boolean): number {
  return Math.max(1, Math.ceil((total + (blank ? 1 : 0)) / PAGE_SQUARES));
}
