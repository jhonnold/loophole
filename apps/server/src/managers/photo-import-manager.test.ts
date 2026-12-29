import { describe, expect, test } from "bun:test";
import { MemoryRateLimiter } from "../adapters/rate-limiter.ts";
import type { PhotoCell, PhotoReadOutcome } from "../ports.ts";
import { FakeClock, FakePhotoReader } from "../test-support/fakes.ts";
import {
  PhotoBusyError,
  PhotoInProgressError,
  PhotoNotFoundError,
  PhotoReaderUnavailableError,
  PhotoReadFailedError,
  PhotoWrongSizeError,
  RateLimitedError,
} from "./errors.ts";
import { PhotoImportManager } from "./photo-import-manager.ts";

const HOUR = 60 * 60 * 1000;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff]);

function setup(dailyLimit = 1000) {
  const clock = new FakeClock(0);
  const reader = new FakePhotoReader();
  const outcomes: PhotoReadOutcome[] = [];
  const manager = new PhotoImportManager({
    reader,
    limiter: new MemoryRateLimiter(clock),
    dailyLimit,
    metrics: { photoRead: (outcome) => outcomes.push(outcome) },
  });
  const read = (userId = "u1", width = 2, height = 2) =>
    manager.read(userId, JPEG, width, height, new AbortController().signal);
  return { clock, reader, outcomes, read };
}

const rows = (...lines: string[]) => ({
  kind: "read" as const,
  rows: lines.map((line) => [...line] as PhotoCell[]),
});

/** The error `read` rejects with. */
async function refusal(read: Promise<unknown>): Promise<Error> {
  const outcome = await read.then(
    () => null,
    (err: Error) => err,
  );
  if (outcome === null) throw new Error("the read was not refused");
  return outcome;
}

describe("PhotoImportManager: the answer", () => {
  test("gives the clues row by row and says which cells couldn't be read", async () => {
    const { reader, outcomes, read } = setup();
    reader.result = rows("3.?", "?02");
    expect(await read("u1", 3, 2)).toEqual({ clues: "3...02", unreadable: [2, 3] });
    expect(reader.reads[0]).toMatchObject({ jpeg: JPEG, width: 3, height: 2 });
    expect(outcomes).toEqual(["read"]);
  });

  test("another size is refused, naming the size seen", async () => {
    const { reader, outcomes, read } = setup();
    reader.result = rows("3.1", "202");
    const err = await refusal(read("u1", 2, 3));
    expect(err).toBeInstanceOf(PhotoWrongSizeError);
    expect(err.message).toContain("looks like 3×2, but you chose 2×3");
    expect(outcomes).toEqual(["wrong-size"]);
  });

  test("no grid, no rows or no clue at all is not found", async () => {
    const { reader, outcomes, read } = setup();
    for (const result of [{ kind: "not-found" as const }, rows(), rows("", ""), rows("..", ".?")]) {
      reader.result = result;
      expect(await refusal(read())).toBeInstanceOf(PhotoNotFoundError);
    }
    expect(outcomes).toEqual(["not-found", "not-found", "not-found", "not-found"]);
  });

  test("rows of different lengths, a failed read and an unavailable reader are told apart", async () => {
    const { reader, outcomes, read } = setup();
    reader.result = rows("22", "2");
    expect(await refusal(read())).toBeInstanceOf(PhotoReadFailedError);
    reader.result = { kind: "failed" };
    expect(await refusal(read())).toBeInstanceOf(PhotoReadFailedError);
    reader.result = { kind: "unavailable" };
    expect(await refusal(read())).toBeInstanceOf(PhotoReaderUnavailableError);
    expect(outcomes).toEqual(["failed", "failed", "unavailable"]);
  });
});

describe("PhotoImportManager: limits", () => {
  test("an account has one read at a time, and the slot is freed when it ends or fails", async () => {
    const { reader, outcomes, read } = setup();
    reader.held = true;
    const first = read();
    expect(await refusal(read())).toBeInstanceOf(PhotoInProgressError);
    expect(outcomes).toEqual(["limited"]);
    reader.result = { kind: "failed" };
    reader.finish();
    await refusal(first);
    reader.held = false;
    reader.result = rows("22", "2.");
    expect((await read()).clues).toBe("222.");
    expect(reader.reads).toHaveLength(2);
  });

  test("the site has four reads at a time", async () => {
    const { reader, outcomes, read } = setup();
    reader.held = true;
    const running = ["a", "b", "c", "d"].map((user) => read(user));
    expect(await refusal(read("e"))).toBeInstanceOf(PhotoBusyError);
    expect(outcomes).toEqual(["busy"]);
    reader.finish();
    await Promise.all(running);
    reader.held = false;
    await read("e");
    expect(reader.reads).toHaveLength(5);
  });

  test("an account has 10 reads an hour, failed ones included, and the window opens again", async () => {
    const { clock, reader, read } = setup();
    reader.result = { kind: "failed" };
    for (let i = 0; i < 10; i++) await refusal(read());
    clock.advance(HOUR / 4);
    const err = await refusal(read());
    expect(err).toBeInstanceOf(RateLimitedError);
    expect((err as RateLimitedError).retryAfterMs).toBe((HOUR * 3) / 4);
    expect(reader.reads).toHaveLength(10);
    reader.result = rows("22", "2.");
    await read("u2");
    clock.advance((HOUR * 3) / 4);
    await read();
  });

  test("an account has 30 reads a day", async () => {
    const { clock, reader, read } = setup();
    for (let hour = 0; hour < 3; hour++) {
      for (let i = 0; i < 10; i++) await read();
      clock.advance(HOUR);
    }
    const err = await refusal(read());
    expect((err as RateLimitedError).retryAfterMs).toBe(21 * HOUR);
    expect(reader.reads).toHaveLength(30);
    clock.advance(21 * HOUR);
    await read();
  });

  test("the site has a daily limit, which refused reads don't use up", async () => {
    const { clock, reader, read } = setup(12);
    for (let i = 0; i < 10; i++) await read("a");
    // Over their own limit: none of these count for the site.
    for (let i = 0; i < 5; i++) await refusal(read("a"));
    // Refused while another read of theirs runs: not counted either.
    reader.held = true;
    const running = read("b");
    await refusal(read("b"));
    reader.finish();
    await running;
    reader.held = false;
    await read("c");
    const err = await refusal(read("d"));
    expect(err).toBeInstanceOf(RateLimitedError);
    expect((err as RateLimitedError).retryAfterMs).toBe(24 * HOUR);
    expect(reader.reads).toHaveLength(12);
    clock.advance(24 * HOUR);
    await read("d");
  });
});
