import {
  DEFAULT_LEVEL,
  encodeEdges,
  type GenerateOptions,
  type GenerateResult,
  generate,
  gradeLevel,
  parsePuzzle,
  serializePuzzle,
  solve,
  verify,
} from "@loophole/core";
import type { Task, TaskOutput } from "../../domain.ts";

/**
 * Share of a generation's progress given to clue removal tests; the whole-board solves after the
 * last test make no progress calls (DECISIONS "Generation progress and cancellation").
 */
const REMOVAL_SHARE = 0.9;

/**
 * Time the rule solver gets to record a unique puzzle's steps after verifying it. Verify's 30 s
 * budget plus this stays inside the verification job's 45 s limit (`VERIFY_TIMEOUT_MS`).
 */
export const TRACE_TIME_LIMIT_MS = 5_000;

/** Puzzles a daily's generation makes at most to find one that needs its level. */
const MAX_LEVEL_TRIES = 100;

/**
 * `generate` for a daily puzzle: makes puzzles until one needs its level, so that a hard day feels
 * hard (PRD FR-22). The generator only promises that the level's rules solve the puzzle; on a 5×5
 * an easier level's often do too. The first try uses the seed as it is, the next ones `<seed>:1`,
 * `<seed>:2` and so on, so the same input gives the same puzzle.
 */
function generateDaily(options: GenerateOptions): GenerateResult {
  const level = options.level ?? DEFAULT_LEVEL;
  for (let i = 0; i < MAX_LEVEL_TRIES; i++) {
    const seed = i === 0 ? options.seed : `${options.seed}:${i}`;
    const result = generate({ ...options, seed });
    if (gradeLevel(result.puzzle) === level) return result;
  }
  throw new Error(`no puzzle that needs ${level} after ${MAX_LEVEL_TRIES} tries`);
}

/**
 * Runs one task to the end on the calling thread. `onProgress` gets values from 0 to 1, only when
 * the whole percent changes. Throws what the core throws for bad input.
 */
export function runTask(task: Task, onProgress: (progress: number) => void): TaskOutput {
  let lastPercent = 0;
  const report = (progress: number) => {
    const percent = Math.floor(progress * 100);
    if (percent <= lastPercent) return;
    lastPercent = percent;
    onProgress(percent / 100);
  };
  switch (task.kind) {
    case "generate": {
      const { width, height, seed, level, day } = task.input;
      const make = day === undefined ? generate : generateDaily;
      const result = make({
        width,
        height,
        seed,
        level,
        onProgress: ({ done, total }) => report((REMOVAL_SHARE * done) / total),
      });
      return {
        kind: "generate",
        generated: {
          puzzle: serializePuzzle(result.puzzle),
          solution: encodeEdges(result.solution),
          steps: result.solve.steps,
        },
      };
    }
    case "verify": {
      const puzzle = parsePuzzle(task.input.puzzle);
      // Default time budget: 30 s (PRD NFR-1). The task runner's timeout is the outer limit.
      const result = verify(puzzle);
      // The trace of a unique puzzle. One that needs search gets the steps up to where the rules
      // got stuck; hints for it fall back to revealed lines (DECISIONS, WT8).
      const unique = result.status === "unique";
      const steps = unique ? solve(puzzle, { timeLimitMs: TRACE_TIME_LIMIT_MS }).steps : [];
      return {
        kind: "verify",
        verified: {
          status: result.status,
          solutions: result.solutions.map(encodeEdges),
          steps,
          level: unique ? gradeLevel(puzzle) : null,
        },
      };
    }
  }
}
