import { describe, expect, test } from "bun:test";
import { MemoryRateLimiter } from "../adapters/rate-limiter.ts";
import type { PhotoReadOutcome } from "../ports.ts";
import { FakeClock, FakePhotoReader, photoOf } from "../test-support/fakes.ts";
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
import { PhotoImportManager } from "./photo-import-manager.ts";

const HOUR = 60 * 60 * 1000;
/** Calls to the reader for each photo. */
const READINGS = 5;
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
  const read = (
    userId = "u1",
    width = 2,
    height = 2,
    signal: AbortSignal = new AbortController().signal,
  ) => manager.read(userId, JPEG, width, height, signal);
  return { clock, reader, outcomes, read };
}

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
    reader.result = photoOf("3.?", "?02");
    expect(await read("u1", 3, 2)).toEqual({ clues: "3...02", unreadable: [2, 3] });
    expect(reader.reads[0]).toMatchObject({ jpeg: JPEG, width: 3, height: 2 });
    expect(outcomes).toEqual(["read"]);
  });

  test("a photo is read five times, and most readings win", async () => {
    const { reader, read } = setup();
    reader.result = photoOf("31", "02");
    reader.next.push(photoOf("21", "02"), { kind: "failed" }, { kind: "not-found" });
    expect(await read()).toEqual({ clues: "3102", unreadable: [] });
    expect(reader.reads).toHaveLength(5);
  });

  test("another size is refused, naming the size seen when it is clear", async () => {
    const { reader, outcomes, read } = setup();
    reader.result = photoOf("3.12", "2023", ".1.2", "30.1");
    const larger = await refusal(read("u1", 5, 4));
    expect(larger).toBeInstanceOf(PhotoWrongSizeError);
    expect(larger.message).toContain("looks like 4×4, but you chose 5×4");
    const smaller = await refusal(read("u1", 4, 3));
    expect(smaller).toBeInstanceOf(PhotoWrongSizeError);
    expect(smaller.message).toContain("don't fit a 4×3 grid");
    expect(outcomes).toEqual(["wrong-size", "wrong-size"]);
  });

  test("a turned page is refused", async () => {
    const { reader, outcomes, read } = setup();
    const photo = photoOf("22", "2.");
    reader.result = { ...photo, reading: { ...photo.reading, upright: false } };
    expect(await refusal(read())).toBeInstanceOf(PhotoSidewaysError);
    expect(outcomes).toEqual(["sideways"]);
  });

  test("no grid, or one without digits, is not found", async () => {
    const { reader, outcomes, read } = setup();
    for (const result of [{ kind: "not-found" as const }, photoOf("..", "..")]) {
      reader.result = result;
      expect(await refusal(read())).toBeInstanceOf(PhotoNotFoundError);
    }
    expect(outcomes).toEqual(["not-found", "not-found"]);
  });

  test("failed readings and an unavailable reader are told apart; one good reading is not enough", async () => {
    const { reader, outcomes, read } = setup();
    reader.result = { kind: "failed" };
    reader.next.push(photoOf("22", "2."));
    expect(await refusal(read())).toBeInstanceOf(PhotoReadFailedError);
    reader.next.push({ kind: "unavailable" });
    expect(await refusal(read())).toBeInstanceOf(PhotoReaderUnavailableError);
    expect(outcomes).toEqual(["failed", "unavailable"]);
  });

  test("a photo most calls found no grid in is not found, even when one call was refused", async () => {
    const { reader, outcomes, read } = setup();
    reader.result = { kind: "not-found" };
    reader.next.push({ kind: "unavailable" });
    expect(await refusal(read())).toBeInstanceOf(PhotoNotFoundError);
    expect(outcomes).toEqual(["not-found"]);
  });

  test("a cancelled read doesn't count as failed, and frees the slot", async () => {
    const { reader, outcomes, read } = setup();
    const cancel = new AbortController();
    reader.held = true;
    reader.result = { kind: "failed" };
    const running = read("u1", 2, 2, cancel.signal);
    cancel.abort();
    reader.finish();
    expect(await refusal(running)).toBeInstanceOf(PhotoCancelledError);
    reader.held = false;
    reader.result = photoOf("22", "2.");
    await read();
    expect(outcomes).toEqual(["cancelled", "read"]);
  });
});

describe("PhotoImportManager: limits", () => {
  test("an account has one photo read at a time, and the slot is freed when it ends or fails", async () => {
    const { reader, outcomes, read } = setup();
    reader.held = true;
    const first = read();
    expect(await refusal(read())).toBeInstanceOf(PhotoInProgressError);
    expect(outcomes).toEqual(["limited"]);
    reader.result = { kind: "failed" };
    reader.finish();
    await refusal(first);
    reader.held = false;
    reader.result = photoOf("22", "2.");
    expect((await read()).clues).toBe("222.");
    expect(reader.reads).toHaveLength(2 * READINGS);
  });

  test("the site has four photos read at a time", async () => {
    const { reader, outcomes, read } = setup();
    reader.held = true;
    const running = ["a", "b", "c", "d"].map((user) => read(user));
    expect(await refusal(read("e"))).toBeInstanceOf(PhotoBusyError);
    expect(outcomes).toEqual(["busy"]);
    reader.finish();
    await Promise.all(running);
    reader.held = false;
    await read("e");
    expect(reader.reads).toHaveLength(5 * READINGS);
  });

  test("an account has 10 photos an hour, failed ones included, and the window opens again", async () => {
    const { clock, reader, read } = setup();
    reader.result = { kind: "failed" };
    for (let i = 0; i < 10; i++) await refusal(read());
    clock.advance(HOUR / 4);
    const err = await refusal(read());
    expect(err).toBeInstanceOf(RateLimitedError);
    expect((err as RateLimitedError).retryAfterMs).toBe((HOUR * 3) / 4);
    expect(reader.reads).toHaveLength(10 * READINGS);
    reader.result = photoOf("22", "2.");
    await read("u2");
    clock.advance((HOUR * 3) / 4);
    await read();
  });

  test("an account has 30 photos a day", async () => {
    const { clock, reader, read } = setup();
    for (let hour = 0; hour < 3; hour++) {
      for (let i = 0; i < 10; i++) await read();
      clock.advance(HOUR);
    }
    const err = await refusal(read());
    expect((err as RateLimitedError).retryAfterMs).toBe(21 * HOUR);
    expect(reader.reads).toHaveLength(30 * READINGS);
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
    expect(reader.reads).toHaveLength(12 * READINGS);
    clock.advance(24 * HOUR);
    await read("d");
  });
});
