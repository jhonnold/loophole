import type { ApiClient, Schemas } from "@loophole/api-client";
import type { Level } from "@loophole/core";

// The puzzle library (Puzzles artboard): its filters, how they live in the page's URL, and pages
// of puzzles from `GET /api/puzzles`.

export type LibraryEntry = Schemas["PuzzleSummary"];

export type SizeRange = "5-7" | "8-15" | "16-30" | "31-100";
export type Source = Schemas["PuzzleSource"];
export type Status = "not-started" | "in-progress" | "solved";

/** The filters a player has picked; one left out is "Any". */
export interface Filters {
  readonly size?: SizeRange;
  readonly level?: Level;
  readonly source?: Source;
  readonly status?: Status;
}

export type FilterName = keyof Filters;

/** Each filter's choices, as the page offers them, with the words for each ("Any" comes first). */
export const FILTERS: readonly {
  readonly name: FilterName;
  readonly label: string;
  readonly options: readonly (readonly [string, string])[];
}[] = [
  {
    name: "size",
    label: "Size",
    options: [
      ["5-7", "5–7"],
      ["8-15", "8–15"],
      ["16-30", "16–30"],
      ["31-100", "Over 30"],
    ],
  },
  {
    name: "level",
    label: "Level",
    options: [
      ["easy", "Easy"],
      ["medium", "Medium"],
      ["hard", "Hard"],
    ],
  },
  {
    name: "source",
    label: "Source",
    options: [
      ["builtin", "Built-in"],
      ["submitted", "Player-made"],
      ["generated", "Generated"],
    ],
  },
  {
    name: "status",
    label: "Status",
    options: [
      ["not-started", "Not started"],
      ["in-progress", "In progress"],
      ["solved", "Solved"],
    ],
  },
];

/** The filters in a URL's query; a value the page doesn't offer counts as "Any". */
export function filtersFrom(params: URLSearchParams): Filters {
  const filters: Record<string, string> = {};
  for (const { name, options } of FILTERS) {
    const value = params.get(name);
    if (value !== null && options.some(([v]) => v === value)) filters[name] = value;
  }
  return filters as Filters;
}

/** The query string for `filters`, in the page's order: "?size=5-7&level=easy", or "" for none. */
export function filtersQuery(filters: Filters): string {
  const params = new URLSearchParams();
  for (const { name } of FILTERS) {
    const value = filters[name];
    if (value !== undefined) params.set(name, value);
  }
  const query = params.toString();
  return query === "" ? "" : `?${query}`;
}

/** How many puzzles a page of the library holds, and Load more adds. */
export const PAGE_SIZE = 20;

export interface LibraryPage {
  readonly items: LibraryEntry[];
  /** How many puzzles match the filters in all. */
  readonly total: number;
}

/**
 * Pages of the library. The status filter needs a login (the API answers 401 without one), so it
 * is sent only when `signedIn`. Resolves to null when the server can't be reached or refuses.
 */
export function createLibrary(client: ApiClient) {
  return {
    async page(
      filters: Filters,
      signedIn: boolean,
      offset: number,
      limit = PAGE_SIZE,
    ): Promise<LibraryPage | null> {
      const { status, ...rest } = filters;
      const query = { ...rest, ...(signedIn && status !== undefined ? { status } : {}) };
      try {
        const { data } = await client.GET("/api/puzzles", {
          params: { query: { ...query, offset, limit } },
        });
        return data ?? null;
      } catch {
        return null;
      }
    },
  };
}
