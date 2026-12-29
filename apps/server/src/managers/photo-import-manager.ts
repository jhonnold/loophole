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

  constructor(deps: PhotoImportManagerDeps) {
    this.#deps = deps;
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
    this.#admit(userId);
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
   * Checks the limits. The two that count nothing come first, so a refused read uses up no quota,
   * and the site's day comes last, so a player over their own limits doesn't use it up either.
   */
  #admit(userId: string): void {
    if (this.#reading.has(userId)) throw this.#count("limited", new PhotoInProgressError());
    if (this.#reading.size >= MAX_IN_PROGRESS) throw this.#count("busy", new PhotoBusyError());
    const { limiter, dailyLimit } = this.#deps;
    const rules: [string, RateRule][] = [
      [`photo-hour:${userId}`, PER_HOUR],
      [`photo-day:${userId}`, PER_DAY],
      ["photo-site", { limit: dailyLimit, windowMs: DAY_MS }],
    ];
    for (const [key, rule] of rules) {
      const decision = limiter.hit(key, rule);
      if (!decision.allowed) {
        throw this.#count("limited", new RateLimitedError(decision.retryAfterMs));
      }
    }
  }

  #count<E extends Error>(outcome: PhotoReadOutcome, error: E): E {
    this.#deps.metrics?.photoRead(outcome);
    return error;
  }
}
