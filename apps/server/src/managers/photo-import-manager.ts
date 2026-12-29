import type {
  PhotoImportMetrics,
  PhotoReadOutcome,
  PuzzlePhotoReader,
  RateLimiter,
  RateRule,
} from "../ports.ts";
import {
  PhotoBusyError,
  PhotoInProgressError,
  PhotoNotFoundError,
  PhotoReaderUnavailableError,
  PhotoReadFailedError,
  PhotoWrongSizeError,
  RateLimitedError,
} from "./errors.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Reads per account. Failed ones count: they cost money too. */
const PER_HOUR: RateRule = { limit: 10, windowMs: HOUR };
const PER_DAY: RateRule = { limit: 30, windowMs: DAY };

/** Reads the whole site runs at once. */
const MAX_IN_PROGRESS = 4;

export interface PhotoImportManagerDeps {
  readonly reader: PuzzlePhotoReader;
  /** Its own limiter: a flood of keys elsewhere must not push out the site's daily count. */
  readonly limiter: RateLimiter;
  /** Reads the whole site may start in a day. */
  readonly dailyLimit: number;
  readonly metrics?: PhotoImportMetrics;
}

/** A board read from a photo, for the player to check. */
export interface PhotoPuzzle {
  /** One character per cell, row-major: 0-3 or '.' (docs/FORMAT.md). */
  readonly clues: string;
  /** The cells that couldn't be read, in ascending order. They are '.' in `clues`. */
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
   * Reads the `width`×`height` grid in `jpeg`. Every read is a paid call, so the limits come first.
   * Throws `PhotoInProgressError`, `PhotoBusyError` or `RateLimitedError` when one is reached,
   * `PhotoNotFoundError` or `PhotoWrongSizeError` when the photo doesn't show such a grid, and
   * `PhotoReadFailedError` or `PhotoReaderUnavailableError` when it couldn't be read.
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
      const result = await this.#deps.reader.read(jpeg, width, height, signal);
      switch (result.kind) {
        case "failed":
          throw this.#count("failed", new PhotoReadFailedError());
        case "unavailable":
          throw this.#count("unavailable", new PhotoReaderUnavailableError());
        case "not-found":
          throw this.#count("not-found", new PhotoNotFoundError());
      }
      const { rows } = result;
      const seenWidth = rows[0]?.length ?? 0;
      const cells = rows.flat();
      // A grid without a single clue is a photo of something else.
      if (cells.every((cell) => cell === "." || cell === "?")) {
        throw this.#count("not-found", new PhotoNotFoundError());
      }
      // Rows of different lengths: the reader lost count, so no size it saw can be named.
      if (rows.some((row) => row.length !== seenWidth)) {
        throw this.#count("failed", new PhotoReadFailedError());
      }
      if (seenWidth !== width || rows.length !== height) {
        const seen = { width: seenWidth, height: rows.length };
        throw this.#count("wrong-size", new PhotoWrongSizeError(seen, { width, height }));
      }
      this.#deps.metrics?.photoRead("read");
      return {
        clues: cells.map((cell) => (cell === "?" ? "." : cell)).join(""),
        unreadable: cells.flatMap((cell, i) => (cell === "?" ? [i] : [])),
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
      ["photo-site", { limit: dailyLimit, windowMs: DAY }],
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
