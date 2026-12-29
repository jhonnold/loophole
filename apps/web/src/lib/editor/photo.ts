import type { ApiClient } from "@loophole/api-client";
import { parsePuzzle } from "@loophole/core";
import { failureMessage, OFFLINE } from "../auth/auth.ts";
import type { Draft } from "./draft.ts";

// Making a puzzle from a photo (PRD FR-34): asking the API to read one, and checking what it read.

/** The most of a photo that is sent: pixels along the longer edge, and in all. */
const MAX_EDGE = 2576;
const MAX_PIXELS = 3_700_000;

export type PhotoResult =
  | {
      readonly ok: true;
      readonly draft: Draft;
      /** Cells that couldn't be read for sure; they are empty in the draft. */
      readonly unreadable: readonly number[];
    }
  | { readonly ok: false; readonly message: string };

/** A board read from a photo that the player hasn't confirmed yet. */
export interface PhotoReview {
  /** The photo as it was sent. */
  readonly photo: Blob;
  /** The draft it replaced, for Discard. */
  readonly before: Draft;
  /** Cells still to check. */
  readonly unreadable: readonly number[];
}

/** The review after the player set `cell`, which counts as checked then. */
export function checkCell(review: PhotoReview, cell: number): PhotoReview {
  if (!review.unreadable.includes(cell)) return review;
  return { ...review, unreadable: review.unreadable.filter((c) => c !== cell) };
}

/** What the player is asked to do with a board read from a photo. */
export function reviewText({ unreadable }: PhotoReview): string {
  const compare = "Compare every number with your photo and correct the board where it differs.";
  if (unreadable.length === 0) return compare;
  const cells = unreadable.length === 1 ? "1 cell couldn't" : `${unreadable.length} cells couldn't`;
  return `${cells} be read for sure and ${unreadable.length === 1 ? "is" : "are"} marked on the board. ${compare}`;
}

/** The size a photo is sent at: shrunk to what the reader can use, never enlarged. */
export function sentSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(
    1,
    MAX_EDGE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  const side = (length: number) => Math.max(1, Math.round(length * scale));
  return { width: side(width), height: side(height) };
}

/** "in 5 minutes", "in 3 hours": how long until a limit opens again. */
function waitText(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return `in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.ceil(minutes / 60);
  return `in ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

function refusal(response: Response, problem: unknown): string {
  if (response.status === 429) {
    const wait = Number(response.headers.get("Retry-After") ?? 0);
    if (wait > 0)
      return `That's as many photos as can be read for now. Try again ${waitText(wait)}.`;
    // Without a wait it is the player's own photo, still being read in another tab.
    const { detail } = (problem ?? {}) as { detail?: unknown };
    if (typeof detail === "string") return detail;
  }
  return failureMessage(response.status, problem);
}

/** Reading puzzles from photos, over the generated API client. */
export function createPhotos(client: ApiClient) {
  return {
    /** The most cells a grid in a photo may have, or null when the site doesn't read photos. */
    async maxCells(): Promise<number | null> {
      try {
        return (await client.GET("/api/auth/config")).data?.photoImport?.maxCells ?? null;
      } catch {
        return null;
      }
    },

    /** Reads the `width`×`height` grid in a photo. Null when `signal` stopped it. */
    async read(
      jpeg: Blob,
      width: number,
      height: number,
      signal: AbortSignal,
    ): Promise<PhotoResult | null> {
      try {
        // Asked first, so that a photo over a limit isn't sent for nothing.
        const asked = await client.GET("/api/puzzle-photos", { signal });
        if (!asked.response.ok) {
          return { ok: false, message: refusal(asked.response, asked.error) };
        }
        const { data, error, response } = await client.POST("/api/puzzle-photos", {
          params: { query: { width, height } },
          headers: { "Content-Type": "image/jpeg" },
          // The generated type has no word for a binary body.
          body: "",
          bodySerializer: () => jpeg,
          signal,
        });
        if (data === undefined) return { ok: false, message: refusal(response, error) };
        const { clues } = parsePuzzle({ v: 1, width, height, clues: data.clues });
        return { ok: true, draft: { width, height, clues }, unreadable: data.unreadable };
      } catch {
        if (signal.aborted) return null;
        return { ok: false, message: OFFLINE };
      }
    },
  };
}
