import { describe, expect, test } from "bun:test";
import { createPuzzle, encodeEdges, serializePuzzle } from "@loophole/core";
import {
  answerCheck,
  type CheckReply,
  type CheckRequest,
  type CheckResult,
  type CheckWorker,
  LiveChecker,
  type Timers,
} from "./checker.ts";

/** Timers that run only when the test says so. */
function fakeTimers() {
  let now = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  let next = 0;
  const timers: Timers = {
    set(fn, ms) {
      pending.set(++next, { at: now + ms, fn });
      return next;
    },
    clear(handle) {
      pending.delete(handle as number);
    },
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...pending].sort((a, b) => a[1].at - b[1].at)) {
      if (t.at > now) continue;
      pending.delete(id);
      t.fn();
    }
  };
  return { timers, advance };
}

function answers(request: CheckRequest): CheckReply[] {
  const all: CheckReply[] = [];
  answerCheck(request, (answer) => all.push(answer));
  return all;
}

class FakeWorker implements CheckWorker {
  readonly requests: CheckRequest[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent<CheckReply>) => void) | null = null;

  postMessage(request: CheckRequest): void {
    this.requests.push(request);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Answers the last request the way the real thread would, or only its first `count` answers. */
  answer(count?: number): void {
    const request = this.requests.at(-1);
    if (request === undefined) throw new Error("nothing to answer");
    for (const data of answers(request).slice(0, count)) {
      this.onmessage?.({ data } as MessageEvent<CheckReply>);
    }
  }
}

function setup() {
  const { timers, advance } = fakeTimers();
  const workers: FakeWorker[] = [];
  const results: CheckResult[] = [];
  const checker = new LiveChecker({
    createWorker: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    onresult: (r) => results.push(r),
    timers,
    debounceMs: 250,
    timeLimitMs: 1_000,
  });
  return { checker, advance, workers, results };
}

const UNIQUE = createPuzzle(2, 2, [2, 2, 2, 2]);
const OPEN = createPuzzle(2, 2);

describe("answerCheck", () => {
  test("gives the verdict with its answers, then a unique puzzle's level", () => {
    const verdict = { id: 7, status: "unique", solutions: ["112211121121"] } as const;
    expect(answers({ id: 7, puzzle: serializePuzzle(UNIQUE), timeLimitMs: 1_000 })).toEqual([
      { ...verdict, level: null, done: false },
      { ...verdict, level: "medium", done: true },
    ]);
    const open = answers({ id: 1, puzzle: serializePuzzle(OPEN), timeLimitMs: 1_000 });
    expect(open).toMatchObject([{ status: "multiple", level: null, done: true }]);
    expect(open[0].solutions).toHaveLength(2);
  });
});

describe("LiveChecker", () => {
  test("checks once after the edits stop, in a worker, and decodes the answers", () => {
    const { checker, advance, workers, results } = setup();
    checker.check(OPEN);
    advance(100);
    checker.check(UNIQUE);
    advance(249);
    expect(workers).toHaveLength(0);
    advance(1);
    expect(workers[0].requests).toEqual([
      { id: 1, puzzle: serializePuzzle(UNIQUE), timeLimitMs: 1_000 },
    ]);
    workers[0].answer();
    expect(results.map((r) => [r.status, r.level])).toEqual([
      ["unique", null],
      ["unique", "medium"],
    ]);
    expect(encodeEdges(results[0].solutions[0])).toBe("112211121121");
  });

  test("an idle worker is reused; a busy one is stopped and replaced, and its answer ignored", () => {
    const { checker, advance, workers, results } = setup();
    checker.check(UNIQUE);
    advance(250);
    workers[0].answer();
    checker.check(OPEN);
    advance(250);
    expect(workers).toHaveLength(1);
    checker.check(UNIQUE);
    advance(250);
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
    const before = results.length;
    workers[0].answer(); // the stopped thread's late answer
    expect(results).toHaveLength(before);
    workers[1].answer();
    expect(results.slice(before).map((r) => r.status)).toEqual(["unique", "unique"]);
  });

  test("a check that overruns its limit is stopped and reported as unknown", () => {
    const { checker, advance, workers, results } = setup();
    checker.check(OPEN);
    advance(250);
    advance(2_999);
    expect(results).toHaveLength(0);
    advance(1);
    expect(workers[0].terminated).toBe(true);
    expect(results).toEqual([{ status: "unknown", solutions: [], level: null }]);
  });

  test("a rating that overruns is stopped and leaves the verdict", () => {
    const { checker, advance, workers, results } = setup();
    checker.check(UNIQUE);
    advance(250);
    workers[0].answer(1);
    advance(3_000);
    expect(workers[0].terminated).toBe(true);
    expect(results.map((r) => [r.status, r.level])).toEqual([["unique", null]]);
  });

  test("an edit while the puzzle is being rated stops the thread", () => {
    const { checker, advance, workers, results } = setup();
    checker.check(UNIQUE);
    advance(250);
    workers[0].answer(1);
    checker.check(OPEN);
    advance(250);
    expect(workers[0].terminated).toBe(true);
    workers[1].answer();
    expect(results.map((r) => r.status)).toEqual(["unique", "multiple"]);
  });

  test("dispose stops a pending check and the worker", () => {
    const { checker, advance, workers } = setup();
    checker.check(OPEN);
    advance(250);
    checker.check(UNIQUE);
    checker.dispose();
    advance(1_000);
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(true);
  });
});
