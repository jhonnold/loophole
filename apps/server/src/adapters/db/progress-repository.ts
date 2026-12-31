import type { Database } from "bun:sqlite";
import type { Level } from "@loophole/core";
import {
  type InProgressPage,
  type ProgressRecord,
  type PuzzleOrigin,
  puzzleSource,
} from "../../domain.ts";
import type { ProgressRepository } from "../../ports.ts";

// A type alias, not an interface, so it satisfies bun:sqlite's binding type.
type ProgressRow = {
  user_id: string;
  puzzle_id: string;
  edges: string;
  shades: string | null;
  elapsed_ms: number;
  solved: number;
  assisted: number;
  version: number;
  device: string;
  created_at: number;
  updated_at: number;
};

const COLUMNS =
  "user_id, puzzle_id, edges, shades, elapsed_ms, solved, assisted, version, device, created_at, updated_at";

type UnsolvedRow = ProgressRow & {
  width: number;
  height: number;
  clues: string;
  origin: PuzzleOrigin;
  builtin: number;
  level: Level;
  daily_day: string | null;
  daily_size: number | null;
};

/**
 * The user's unsolved records on puzzles in the library: published, and for a daily once its day is
 * over (`014_listed_at.sql`). `d` is the daily row when the puzzle is a daily one.
 */
const UNSOLVED_FROM = `FROM progress pr
  JOIN puzzles p ON p.id = pr.puzzle_id
  LEFT JOIN dailies d ON d.puzzle_id = p.id
  WHERE pr.user_id = $userId AND pr.solved = 0
    AND p.status = 'published' AND p.listed_at <= $now`;

const PR_COLUMNS = COLUMNS.split(", ")
  .map((c) => `pr.${c}`)
  .join(", ");

/** Saved progress in SQLite, keyed by user and puzzle. */
export class SqliteProgressRepository implements ProgressRepository {
  readonly #get;
  readonly #put;
  readonly #delete;
  readonly #listUnsolved;
  readonly #countUnsolved;

  constructor(db: Database) {
    this.#get = db.query<ProgressRow, { userId: string; puzzleId: string }>(
      `SELECT ${COLUMNS} FROM progress WHERE user_id = $userId AND puzzle_id = $puzzleId`,
    );
    this.#put = db.query<void, ProgressRow>(
      `INSERT OR REPLACE INTO progress (${COLUMNS}) VALUES ($user_id, $puzzle_id, $edges, $shades, $elapsed_ms, $solved, $assisted, $version, $device, $created_at, $updated_at)`,
    );
    this.#delete = db.query<void, { userId: string; puzzleId: string }>(
      "DELETE FROM progress WHERE user_id = $userId AND puzzle_id = $puzzleId",
    );
    this.#listUnsolved = db.query<
      UnsolvedRow,
      { userId: string; now: number; offset: number; limit: number }
    >(
      `SELECT ${PR_COLUMNS}, p.width, p.height, p.clues, p.origin, p.builtin, p.level, d.day AS daily_day, d.size AS daily_size
      ${UNSOLVED_FROM}
      ORDER BY pr.updated_at DESC, pr.puzzle_id LIMIT $limit OFFSET $offset`,
    );
    this.#countUnsolved = db.query<{ total: number }, { userId: string; now: number }>(
      `SELECT count(*) AS total ${UNSOLVED_FROM}`,
    );
  }

  get(userId: string, puzzleId: string): ProgressRecord | null {
    const row = this.#get.get({ userId, puzzleId });
    return row === null ? null : fromRow(row);
  }

  put(record: ProgressRecord): void {
    this.#put.run({
      user_id: record.userId,
      puzzle_id: record.puzzleId,
      edges: record.edges,
      shades: record.shades,
      elapsed_ms: record.elapsedMs,
      solved: record.solved ? 1 : 0,
      assisted: record.assisted ? 1 : 0,
      version: record.version,
      device: record.device,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    });
  }

  delete(userId: string, puzzleId: string): void {
    this.#delete.run({ userId, puzzleId });
  }

  listUnsolved(
    userId: string,
    page: { readonly offset: number; readonly limit: number },
    now: number,
  ): InProgressPage {
    const rows = this.#listUnsolved.all({ userId, now, offset: page.offset, limit: page.limit });
    return {
      items: rows.map((row) => ({
        record: fromRow(row),
        width: row.width,
        height: row.height,
        clues: row.clues,
        source: puzzleSource({ origin: row.origin, builtin: row.builtin === 1 }),
        level: row.level,
        daily:
          row.daily_day === null || row.daily_size === null
            ? null
            : { day: row.daily_day, size: row.daily_size },
      })),
      total: this.#countUnsolved.get({ userId, now })?.total ?? 0,
    };
  }
}

function fromRow(row: ProgressRow): ProgressRecord {
  return {
    userId: row.user_id,
    puzzleId: row.puzzle_id,
    edges: row.edges,
    shades: row.shades,
    elapsedMs: row.elapsed_ms,
    solved: row.solved === 1,
    assisted: row.assisted === 1,
    version: row.version,
    device: row.device,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
