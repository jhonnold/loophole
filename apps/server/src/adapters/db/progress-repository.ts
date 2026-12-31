import type { Database } from "bun:sqlite";
import type { InProgressPage, ProgressRecord } from "../../domain.ts";
import type { ProgressRepository } from "../../ports.ts";
import { DAILY_COLUMNS, type DailyColumns, dailyKey, LISTED } from "./library-sql.ts";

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

type UnsolvedRow = ProgressRow &
  DailyColumns & {
    width: number;
    height: number;
    clues: string;
  };

/** The user's unsolved records on puzzles in the library. */
const UNSOLVED_FROM = `FROM progress pr
  JOIN puzzles p ON p.id = pr.puzzle_id
  LEFT JOIN dailies d ON d.puzzle_id = p.id
  WHERE pr.user_id = $userId AND pr.solved = 0 AND ${LISTED}`;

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
      `SELECT ${PR_COLUMNS}, p.width, p.height, p.clues, ${DAILY_COLUMNS}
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
        daily: dailyKey(row),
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
