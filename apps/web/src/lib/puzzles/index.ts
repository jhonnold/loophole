import { createApiClient } from "@loophole/api-client";
import { apiSource } from "./api.ts";
import { withServer } from "./combined.ts";
import { fixtureSource } from "./fixtures.ts";
import { createPuzzleGenerator } from "./generate.ts";
import { createLibrary } from "./library.ts";
import { createReports } from "./reports.ts";
import type { PuzzleSource } from "./source.ts";

export { type GenerateResult, jobStatusText, NEW_PUZZLE_SIZES } from "./generate.ts";
export {
  FILTERS,
  type Filters,
  filtersFrom,
  filtersQuery,
  type LibraryEntry,
  type LibraryPage,
  PAGE_SIZE,
} from "./library.ts";
export type { ReportedPuzzle } from "./reports.ts";
export {
  levelName,
  type PuzzleEntry,
  type PuzzleSource,
  type PuzzleSummary,
  puzzleSubtitle,
  puzzleTitle,
} from "./source.ts";

/** The puzzle source the play screens use: the built-in fixtures, then puzzles from the API. */
export const puzzleSource: PuzzleSource = withServer(fixtureSource, apiSource(createApiClient()));

/** Reporting puzzles and the admins' list of reports. */
export const reports = createReports(createApiClient());

/** New practice puzzles from the server (Home's Practice section). */
export const generator = createPuzzleGenerator(createApiClient());

/** The puzzle library from the API (the Puzzles page). */
export const library = createLibrary(createApiClient());
