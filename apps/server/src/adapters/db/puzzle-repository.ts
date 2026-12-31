import type { Database } from "bun:sqlite";
import {
  DEFAULT_LEVEL,
  LEVELS,
  type Level,
  type Puzzle,
  type PuzzleWireV1,
  parsePuzzle,
  serializePuzzle,
} from "@loophole/core";
import {
  type LibraryEntry,
  type LibraryPage,
  type LibraryQuery,
  type PuzzleOrigin,
  type PuzzleRecord,
  type PuzzleStatus,
  SIZE_BUCKETS,
} from "../../domain.ts";
import type { PuzzleRepository } from "../../ports.ts";

// A type alias, not an interface, so it satisfies bun:sqlite's binding type.
type PuzzleRow = {
  id: string;
  width: number;
  height: number;
  clues: string;
  seed: string | null;
  generator_version: string | null;
  level: Level;
  origin: PuzzleOrigin;
  builtin: number;
  status: PuzzleStatus;
  solution_key: string;
  trace_key: string | null;
  created_at: number;
  creator_id: string | null;
  release_at: number | null;
};

const COLUMNS =
  "id, width, height, clues, seed, generator_version, level, origin, builtin, status, solution_key, trace_key, created_at, creator_id, release_at";

type LibraryRow = PuzzleRow & {
  creator_name: string | null;
  progress_solved: number | null;
  progress_elapsed_ms: number | null;
  progress_edges: string | null;
  daily_day: string | null;
  daily_size: number | null;
  attempt_finished_at: number | null;
};

/** The library's parameters; every one is bound on every call, null when its filter is off. */
type LibraryParams = {
  viewer: string | null;
  now: number;
  kind: string | null;
  minSide: number | null;
  maxSide: number | null;
  level: string | null;
  source: string | null;
  status: string | null;
};

/** The puzzle `p` and the viewer's progress on it, `pr`. */
const LIBRARY_FROM = `FROM puzzles p
  LEFT JOIN progress pr ON pr.puzzle_id = p.id AND pr.user_id = $viewer`;

/** Published puzzles that pass the filters; a daily, once its day is over (`014_listed_at.sql`). */
const LIBRARY_WHERE = `WHERE p.status = 'published' AND p.listed_at <= $now
    AND ($kind IS NULL
      OR ($kind = 'daily' AND p.release_at IS NOT NULL)
      OR ($kind = 'players' AND p.origin = 'submitted')
      OR ($kind = 'mine' AND p.creator_id = $viewer))
    AND ($minSide IS NULL OR max(p.width, p.height) BETWEEN $minSide AND $maxSide)
    AND ($level IS NULL OR p.level = $level)
    AND ($source IS NULL
      OR ($source = 'builtin' AND p.builtin = 1)
      OR ($source = 'generated' AND p.builtin = 0 AND p.origin = 'generated')
      OR ($source = 'submitted' AND p.origin = 'submitted'))
    AND ($status IS NULL
      OR ($status = 'not-started' AND pr.user_id IS NULL)
      OR ($status = 'in-progress' AND pr.solved = 0)
      OR ($status = 'solved' AND pr.solved = 1))`;

const P_COLUMNS = COLUMNS.split(", ")
  .map((c) => `p.${c}`)
  .join(", ");

/**
 * Puzzles in SQLite. Clues are stored as the wire format's clue string; of `meta`, only the
 * generator version is kept, in its own column. The level has its own column too, and a loaded
 * puzzle gets `meta.level` back from it (left out at hard, as the generator does), so hints use
 * the puzzle's level.
 */
export class SqlitePuzzleRepository implements PuzzleRepository {
  readonly #insert;
  readonly #get;
  readonly #listLibrary;
  readonly #countLibrary;
  readonly #findByClues;
  readonly #setStatus;
  readonly #setBuiltinLevel;

  constructor(db: Database) {
    this.#insert = db.query<void, PuzzleRow>(
      `INSERT INTO puzzles (${COLUMNS}) VALUES ($id, $width, $height, $clues, $seed, $generator_version, $level, $origin, $builtin, $status, $solution_key, $trace_key, $created_at, $creator_id, $release_at) ON CONFLICT (id) DO NOTHING`,
    );
    this.#get = db.query<PuzzleRow, { id: string }>(
      `SELECT ${COLUMNS} FROM puzzles WHERE id = $id`,
    );
    this.#listLibrary = db.query<LibraryRow, LibraryParams & { offset: number; limit: number }>(
      `SELECT ${P_COLUMNS}, u.username AS creator_name, pr.solved AS progress_solved, pr.elapsed_ms AS progress_elapsed_ms,
        pr.edges AS progress_edges, d.day AS daily_day, d.size AS daily_size, a.finished_at AS attempt_finished_at
      ${LIBRARY_FROM}
      LEFT JOIN users u ON u.id = p.creator_id
      LEFT JOIN dailies d ON d.puzzle_id = p.id
      LEFT JOIN attempts a ON a.puzzle_id = p.id AND a.user_id = $viewer
      ${LIBRARY_WHERE}
      ORDER BY p.listed_at DESC, p.id LIMIT $limit OFFSET $offset`,
    );
    this.#countLibrary = db.query<{ level: Level; total: number }, LibraryParams>(
      `SELECT p.level, count(*) AS total ${LIBRARY_FROM} ${LIBRARY_WHERE} GROUP BY p.level`,
    );
    this.#findByClues = db.query<PuzzleRow, { width: number; height: number; clues: string }>(
      `SELECT ${COLUMNS} FROM puzzles WHERE width = $width AND height = $height AND clues = $clues ORDER BY created_at, id LIMIT 1`,
    );
    this.#setStatus = db.query<void, { id: string; status: PuzzleStatus }>(
      "UPDATE puzzles SET status = $status WHERE id = $id",
    );
    this.#setBuiltinLevel = db.query<void, { id: string; level: Level }>(
      "UPDATE puzzles SET level = $level WHERE id = $id AND builtin = 1 AND level <> $level",
    );
  }

  insert(record: PuzzleRecord): void {
    this.#insert.run(toRow(record));
  }

  get(id: string): PuzzleRecord | null {
    const row = this.#get.get({ id });
    return row === null ? null : fromRow(row);
  }

  listLibrary(query: LibraryQuery): LibraryPage {
    const bucket = query.size === undefined ? null : SIZE_BUCKETS[query.size];
    const params: LibraryParams = {
      viewer: query.viewerId,
      now: query.now,
      kind: query.kind ?? null,
      minSide: bucket?.minSide ?? null,
      maxSide: bucket?.maxSide ?? null,
      level: query.level ?? null,
      source: query.source ?? null,
      status: query.status ?? null,
    };
    const rows = this.#listLibrary.all({ ...params, offset: query.offset, limit: query.limit });
    const levels = { easy: 0, medium: 0, hard: 0 };
    for (const row of this.#countLibrary.all({ ...params, level: null })) {
      levels[row.level] = row.total;
    }
    return {
      items: rows.map(toEntry),
      total:
        query.level === undefined
          ? LEVELS.reduce((sum, level) => sum + levels[level], 0)
          : levels[query.level],
      levels,
    };
  }

  findByClues(puzzle: Puzzle): PuzzleRecord | null {
    const { width, height, clues } = serializePuzzle(puzzle);
    const row = this.#findByClues.get({ width, height, clues });
    return row === null ? null : fromRow(row);
  }

  setStatus(id: string, status: PuzzleStatus): boolean {
    return this.#setStatus.run({ id, status }).changes === 1;
  }

  setBuiltinLevel(id: string, level: Level): boolean {
    return this.#setBuiltinLevel.run({ id, level }).changes === 1;
  }
}

function toEntry(row: LibraryRow): LibraryEntry {
  const daily =
    row.daily_day === null || row.daily_size === null
      ? null
      : { day: row.daily_day, size: row.daily_size };
  const solved = row.progress_solved === 1;
  return {
    record: fromRow(row),
    creatorName: row.creator_name,
    daily,
    progress:
      row.progress_edges === null || row.progress_elapsed_ms === null
        ? null
        : {
            solved,
            elapsedMs: row.progress_elapsed_ms,
            edges: row.progress_edges,
            late: solved && daily !== null && row.attempt_finished_at === null,
          },
  };
}

function toRow(r: PuzzleRecord): PuzzleRow {
  const wire = serializePuzzle(r.puzzle);
  return {
    id: r.id,
    width: wire.width,
    height: wire.height,
    clues: wire.clues,
    seed: wire.seed ?? null,
    generator_version: wire.meta?.generator ?? null,
    level: r.level,
    origin: r.origin,
    builtin: r.builtin ? 1 : 0,
    status: r.status,
    solution_key: r.solutionKey,
    trace_key: r.traceKey,
    created_at: r.createdAt,
    creator_id: r.creatorId,
    release_at: r.releaseAt,
  };
}

function fromRow(row: PuzzleRow): PuzzleRecord {
  const wire: PuzzleWireV1 = { v: 1, width: row.width, height: row.height, clues: row.clues };
  if (row.seed !== null) wire.seed = row.seed;
  const meta: Record<string, string> = {};
  if (row.generator_version !== null) meta.generator = row.generator_version;
  if (row.level !== DEFAULT_LEVEL) meta.level = row.level;
  if (Object.keys(meta).length > 0) wire.meta = meta;
  return {
    id: row.id,
    puzzle: parsePuzzle(wire),
    origin: row.origin,
    builtin: row.builtin === 1,
    status: row.status,
    level: row.level,
    solutionKey: row.solution_key,
    traceKey: row.trace_key,
    createdAt: row.created_at,
    creatorId: row.creator_id,
    releaseAt: row.release_at,
  };
}
