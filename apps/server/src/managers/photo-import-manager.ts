import type {
  PhotoImportMetrics,
  PhotoReadOutcome,
  PhotoReadResult,
  PuzzlePhotoReader,
  RateLimiter,
  RateRule,
} from "../ports.ts";
import { DAY_MS } from "./days.ts";
import {
  PhotoBusyError,
  PhotoCancelledError,
  PhotoInProgressError,
  PhotoNotFoundError,
  PhotoReaderUnavailableError,
  PhotoReadFailedError,
  PhotoSidewaysError,
  PhotoWrongSizeError,
  RateLimitedError,
} from "./errors.ts";
import { MIN_TRUSTED, placeDigits } from "./photo-grid.ts";

const HOUR = 60 * 60 * 1000;

/**
 * The largest grid photos are read at, in cells (20×20, or 14×24). Measured with
 * `scripts/eval-photo-reader.ts`: larger ones are mostly refused or misread. The API checks it, so
 * that the script can still measure larger grids.
 */
export const PHOTO_MAX_CELLS = 400;

/**
 * How often the reader looks at one photo. Its readings differ, so they are compared; a cheap model
 * asked five times at once beats one long look (DECISIONS "Reading photos: places, not cells").
 */
const READINGS = 5;

/** Photos per account. Failed ones count: they cost money too. */
const PER_HOUR: RateRule = { limit: 10, windowMs: HOUR };
const PER_DAY: RateRule = { limit: 30, windowMs: DAY_MS };

/** Photos the whole site reads at once. */
const MAX_IN_PROGRESS = 4;

export interface PhotoImportManagerDeps {
  readonly reader: PuzzlePhotoReader;
  /** Its own limiter: a flood of keys elsewhere must not push out the site's daily count. */
  readonly limiter: RateLimiter;
  /** Photos the whole site may read in a day. */
  readonly dailyLimit: number;
  readonly metrics?: PhotoImportMetrics;
}

/** A board read from a photo, for the player to check. */
export interface PhotoPuzzle {
  /** One character per cell, row-major: 0-3 or '.' (docs/FORMAT.md). */
  readonly clues: string;
  /** The cells that couldn't be read for sure, in ascending order. They are '.' in `clues`. */
  readonly unreadable: readonly number[];
}

/** Reads a puzzle's clues from a photo (PRD FR-34). Nothing is stored, the photo least of all. */
export class PhotoImportManager {
  readonly #deps: PhotoImportManagerDeps;
  /** Users with a read in progress. */
  readonly #reading = new Set<string>();
  /** Users whose photo is still arriving. */
  readonly #sending = new Set<string>();

  constructor(deps: PhotoImportManagerDeps) {
    this.#deps = deps;
  }

  /**
   * Takes in a player's photo, one at a time: a photo that never fully arrives is held in memory
   * until its connection times out. Throws as `check` does.
   */
  async receive<T>(userId: string, photo: () => Promise<T>): Promise<T> {
    this.check(userId);
    this.#sending.add(userId);
    try {
      return await photo();
    } finally {
      this.#sending.delete(userId);
    }
  }

  /**
   * Reads the `width`×`height` grid in `jpeg`. Every read is paid for, so the limits come first.
   * Throws `PhotoInProgressError`, `PhotoBusyError` or `RateLimitedError` when one is reached,
   * `PhotoNotFoundError`, `PhotoSidewaysError` or `PhotoWrongSizeError` when the photo doesn't show
   * such a grid upright, `PhotoReadFailedError` or `PhotoReaderUnavailableError` when it couldn't be
   * read, and `PhotoCancelledError` when `signal` stopped it.
   */
  async read(
    userId: string,
    jpeg: Uint8Array,
    width: number,
    height: number,
    signal: AbortSignal,
  ): Promise<PhotoPuzzle> {
    this.check(userId);
    // Counted only once every limit lets it through: a refused read uses up no quota.
    for (const [key, rule] of this.#rules(userId)) this.#deps.limiter.hit(key, rule);
    this.#reading.add(userId);
    try {
      const results = await Promise.all(
        Array.from({ length: READINGS }, () => this.#deps.reader.read(jpeg, width, height, signal)),
      );
      if (signal.aborted) throw this.#count("cancelled", new PhotoCancelledError());
      const readings = results.flatMap((r) =>
        r.kind === "read" && r.reading.digits.length > 0 ? [r.reading] : [],
      );
      const count = (kind: PhotoReadResult["kind"]) =>
        results.filter((r) => r.kind === kind).length;
      if (readings.length < MIN_TRUSTED) {
        // Most calls gave an answer, so it is the photo: one without digits shows something else.
        if ((count("failed") + count("unavailable")) * 2 < READINGS) {
          throw this.#count("not-found", new PhotoNotFoundError());
        }
        if (count("unavailable") > 0) {
          throw this.#count("unavailable", new PhotoReaderUnavailableError());
        }
        throw this.#count("failed", new PhotoReadFailedError());
      }
      if (readings.filter((r) => r.upright).length * 2 < readings.length) {
        throw this.#count("sideways", new PhotoSidewaysError());
      }
      const grid = await placeDigits(readings, width, height);
      if (grid.kind !== "placed") {
        const seen = grid.kind === "smaller" ? grid : null;
        throw this.#count("wrong-size", new PhotoWrongSizeError(seen, { width, height }));
      }
      this.#deps.metrics?.photoRead("read");
      return {
        clues: grid.cells.map((cell) => (cell === "?" ? "." : cell)).join(""),
        unreadable: grid.cells.flatMap((cell, i) => (cell === "?" ? [i] : [])),
      };
    } finally {
      this.#reading.delete(userId);
    }
  }

  /**
   * Throws what `read` would throw when a limit is reached, and counts nothing towards them. Asked
   * before a photo is taken in, so that one that would be refused isn't sent for nothing.
   */
  check(userId: string): void {
    if (this.#reading.has(userId) || this.#sending.has(userId)) {
      throw this.#count("limited", new PhotoInProgressError());
    }
    if (this.#reading.size >= MAX_IN_PROGRESS) throw this.#count("busy", new PhotoBusyError());
    for (const [key, rule] of this.#rules(userId)) {
      const decision = this.#deps.limiter.peek(key, rule);
      if (!decision.allowed) {
        throw this.#count("limited", new RateLimitedError(decision.retryAfterMs));
      }
    }
  }

  #rules(userId: string): [string, RateRule][] {
    return [
      [`photo-hour:${userId}`, PER_HOUR],
      [`photo-day:${userId}`, PER_DAY],
      ["photo-site", { limit: this.#deps.dailyLimit, windowMs: DAY_MS }],
    ];
  }

  #count<E extends Error>(outcome: PhotoReadOutcome, error: E): E {
    this.#deps.metrics?.photoRead(outcome);
    return error;
  }
}
