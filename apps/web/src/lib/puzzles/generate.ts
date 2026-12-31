import type { ApiClient, Schemas } from "@loophole/api-client";
import type { Level } from "@loophole/core";
import { failureMessage } from "../auth/auth.ts";
import { waitText } from "../wait-text.ts";

export type Job = Schemas["Job"];

/** The sizes a new practice puzzle comes in. */
export const NEW_PUZZLE_SIZES: readonly number[] = [5, 7, 10, 15];

export type GenerateResult =
  | { readonly ok: true; readonly puzzleId: string }
  | { readonly ok: false; readonly message: string };

export interface GenerateOptions {
  /** Time between two looks at the job. */
  readonly intervalMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  /** Stops following the job when aborted (the page was left); the job itself carries on. */
  readonly signal?: AbortSignal;
  /** Called with the job each time it is read, for a progress line. */
  readonly onJob?: (job: Job) => void;
}

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";
const FAILED = "The puzzle couldn't be made. Try again.";
const STOPPED = "Stopped waiting for the puzzle.";
/** Extra tries for a look at the job that fails: a blip shouldn't end a wait of minutes. */
const POLL_RETRIES = 2;

/**
 * Why a request was refused. A 429 with a wait is the limit per hour. Otherwise the server's own
 * words first: its other 429 here says how many puzzles the player already has on the way, which the
 * generic "too many attempts" would not.
 */
function refusal(response: Response, problem: unknown): string {
  const wait = Number(response.headers.get("Retry-After") ?? 0);
  if (response.status === 429 && wait > 0) {
    return `Too many new puzzles from your connection. Try again ${waitText(wait)}.`;
  }
  const detail = (problem as { detail?: unknown } | undefined)?.detail;
  return typeof detail === "string" ? detail : failureMessage(response.status, problem);
}

/** What a job's progress line says: waiting in the queue, or how far generation has got. */
export function jobStatusText(job: Job): string {
  if (job.status === "queued") return "Waiting for its turn…";
  return `Making the puzzle… ${Math.round(job.progress * 100)}%`;
}

/** New practice puzzles from the server's worker (PRD FR-7, FR-11), over the generated client. */
export function createPuzzleGenerator(client: ApiClient) {
  async function readOnce(last: Job): Promise<Job | string> {
    try {
      const { data, error, response } = await client.GET("/api/jobs/{id}", {
        params: { path: { id: last.id } },
      });
      // Too many requests from this address just now: the job carries on, so keep waiting.
      if (response.status === 429) return last;
      return data ?? refusal(response, error);
    } catch {
      return OFFLINE;
    }
  }

  /** Looks at the job, trying again after a short wait when the look fails. */
  async function read(last: Job, wait: () => Promise<void>): Promise<Job | string> {
    let job = await readOnce(last);
    for (let retry = 0; retry < POLL_RETRIES && typeof job === "string"; retry++) {
      await wait();
      job = await readOnce(last);
    }
    return job;
  }

  return {
    /**
     * Queues a `width` × `height` puzzle at `level` and waits until it is made, however long the
     * queue is. Resolves to the new puzzle's id, or to a message saying why there is none.
     */
    async generate(
      width: number,
      height: number,
      level: Level,
      options: GenerateOptions = {},
    ): Promise<GenerateResult> {
      const interval = options.intervalMs ?? 1_000;
      const sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
      let job: Job | string;
      try {
        const { data, error, response } = await client.POST("/api/jobs/generate", {
          body: { width, height, level },
        });
        job = data ?? refusal(response, error);
      } catch {
        job = OFFLINE;
      }
      for (;;) {
        if (typeof job === "string") return { ok: false, message: job };
        options.onJob?.(job);
        if (job.status === "done" && job.result !== null) {
          return { ok: true, puzzleId: job.result.puzzleId };
        }
        if (job.status === "failed" || job.status === "timeout") {
          return { ok: false, message: FAILED };
        }
        await sleep(interval);
        if (options.signal?.aborted) return { ok: false, message: STOPPED };
        job = await read(job, () => sleep(interval));
      }
    },
  };
}

export type PuzzleGenerator = ReturnType<typeof createPuzzleGenerator>;
