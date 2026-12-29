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
      `You already have ${limit} puzzles being generated. Wait for one to finish, then try again.`,
    );
    this.name = "TooManyPendingJobsError";
  }
}

/** The email and password don't match an account. Says nothing about which one was wrong. */
export class InvalidCredentialsError extends Error {
  constructor() {
    super("The email or password is wrong.");
    this.name = "InvalidCredentialsError";
  }
}

/** The sign-up form's CAPTCHA token was refused. */
export class CaptchaFailedError extends Error {
  constructor() {
    super("The CAPTCHA check failed. Try again.");
    this.name = "CaptchaFailedError";
  }
}

/** An email verification or password reset link is unknown, used or expired. */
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
    super("This daily puzzle's day is over; it can still be played, but not ranked.");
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

/** The display name is reserved or not allowed. */
export class InvalidDisplayNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDisplayNameError";
  }
}

/** Another player already shows this display name. */
export class DisplayNameTakenError extends Error {
  constructor() {
    super("Another player already has that name.");
    this.name = "DisplayNameTakenError";
  }
}

/**
 * Why a single sign-on login failed: the provider refused it or it could not be checked
 * (`failed`), the provider gave no email (`no-email`), or it gave an email it hasn't verified that
 * an existing account uses (`email-unverified`).
 */
export type OidcLoginFailure = "failed" | "no-email" | "email-unverified";

export class OidcLoginError extends Error {
  constructor(readonly reason: OidcLoginFailure) {
    super(`Single sign-on failed: ${reason}.`);
    this.name = "OidcLoginError";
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
        ? `The numbers in this photo don't fit a ${size} grid. Check the size, or take the photo from straight above with the whole grid in it.`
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
