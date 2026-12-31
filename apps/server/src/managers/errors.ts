import type { GridSize } from "./photo-grid.ts";

/** The job queue already holds as many queued jobs as allowed; try again later. */
export class QueueFullError extends Error {
  constructor(limit: number) {
    super(`The job queue is full (${limit} jobs waiting). Try again later.`);
    this.name = "QueueFullError";
  }
}

/**
 * The requester already has as many generations queued or running as allowed; one has to finish
 * first (DECISIONS, WT21 "Worker fairness").
 */
export class TooManyPendingJobsError extends Error {
  constructor(limit: number) {
    super(
      `The server is already making ${limit} puzzles for you. Wait until one is finished, then try again.`,
    );
    this.name = "TooManyPendingJobsError";
  }
}

/** The username and password don't match an account. Says nothing about which one was wrong. */
export class InvalidCredentialsError extends Error {
  constructor() {
    super("The username or password is wrong.");
    this.name = "InvalidCredentialsError";
  }
}

/** The password is right, but no admin has approved the account yet. */
export class AwaitingApprovalError extends Error {
  constructor() {
    super(
      "An admin hasn't approved your account yet. Until then, you can play without an account.",
    );
    this.name = "AwaitingApprovalError";
  }
}

/** As many sign-ups are waiting for an admin as allowed. */
export class WaitingListFullError extends Error {
  constructor() {
    super("Too many people are waiting for approval right now. Try again in a few days.");
    this.name = "WaitingListFullError";
  }
}

/** The username is reserved. */
export class UsernameNotAllowedError extends Error {
  constructor(username: string) {
    super(`"${username}" can't be used as a username.`);
    this.name = "UsernameNotAllowedError";
  }
}

/** Another player, or a waiting sign-up, already has this username. */
export class UsernameTakenError extends Error {
  constructor() {
    super("That username is taken. Choose another one.");
    this.name = "UsernameTakenError";
  }
}

/** A password reset link is unknown, used or expired. */
export class InvalidTokenError extends Error {
  constructor() {
    super("This link is invalid or has expired.");
    this.name = "InvalidTokenError";
  }
}

/** Too many attempts for this account or address; try again after `retryAfterMs`. */
export class RateLimitedError extends Error {
  constructor(readonly retryAfterMs: number) {
    super("Too many attempts. Try again later.");
    this.name = "RateLimitedError";
  }
}

/** A board does not fit its puzzle (wrong length or a bad character). */
export class InvalidBoardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidBoardError";
  }
}

/** There is no published puzzle with this id. */
export class PuzzleNotFoundError extends Error {
  constructor(id: string) {
    super(`No published puzzle with id ${id}.`);
    this.name = "PuzzleNotFoundError";
  }
}

/** There is no daily puzzle here: an unknown day or puzzle, a day still to come, or a practice puzzle. */
export class DailyNotFoundError extends Error {
  constructor(message = "No daily puzzle here.") {
    super(message);
    this.name = "DailyNotFoundError";
  }
}

/** A ranked attempt can only be started on the daily's own UTC day. */
export class DailyEndedError extends Error {
  constructor() {
    super("This daily puzzle's day is over. You can still play it, but your solve isn't ranked.");
    this.name = "DailyEndedError";
  }
}

/** The player has no ranked attempt at this puzzle to finish. */
export class AttemptNotFoundError extends Error {
  constructor() {
    super("Start a ranked attempt before sending a solution.");
    this.name = "AttemptNotFoundError";
  }
}

/** A ranked attempt's board is not the puzzle's solution. */
export class WrongSolutionError extends Error {
  constructor() {
    super("That board is not the solution.");
    this.name = "WrongSolutionError";
  }
}

/** This account is already having a photo read; one at a time. */
export class PhotoInProgressError extends Error {
  constructor() {
    super("Another photo of yours is still being read. Wait for it to finish.");
    this.name = "PhotoInProgressError";
  }
}

/** The site is reading as many photos at once as it allows. */
export class PhotoBusyError extends Error {
  constructor() {
    super("Other photos are being read right now. Try again in a minute.");
    this.name = "PhotoBusyError";
  }
}

/** The photo shows no Slitherlink grid, or one without clues. */
export class PhotoNotFoundError extends Error {
  constructor() {
    super("No Slitherlink grid was found in this photo. Try a closer, sharper one.");
    this.name = "PhotoNotFoundError";
  }
}

/** The page is turned in the photo; digits are read upright only. */
export class PhotoSidewaysError extends Error {
  constructor() {
    super("The page looks turned. Turn the photo until its numbers are upright, then try again.");
    this.name = "PhotoSidewaysError";
  }
}

/** The numbers in the photo don't fit a grid of the size the player chose. */
export class PhotoWrongSizeError extends Error {
  /** `seen` is null when the grid is another size, but which one is unclear. */
  constructor(seen: GridSize | null, chosen: GridSize) {
    const size = `${chosen.width}×${chosen.height}`;
    super(
      seen === null
        ? `The numbers in this photo don't fit a ${size} grid. Check the size, or take a new photo from straight above. The whole grid must be in it.`
        : `The photo looks like ${seen.width}×${seen.height}, but you chose ${size}. Check the size, or get the whole grid in the photo.`,
    );
    this.name = "PhotoWrongSizeError";
  }
}

/** The reader gave no usable answer. */
export class PhotoReadFailedError extends Error {
  constructor() {
    super("The photo could not be read. Try again, or try a sharper photo.");
    this.name = "PhotoReadFailedError";
  }
}

/** The player stopped the read or left, so nobody sees this. */
export class PhotoCancelledError extends Error {
  constructor() {
    super("Reading the photo was cancelled.");
    this.name = "PhotoCancelledError";
  }
}

/** The photo reader can't be used now: its credit is used up, it is overloaded or it is down. */
export class PhotoReaderUnavailableError extends Error {
  constructor() {
    super("Reading photos isn't available right now. Try again later, or type the clues in.");
    this.name = "PhotoReaderUnavailableError";
  }
}
