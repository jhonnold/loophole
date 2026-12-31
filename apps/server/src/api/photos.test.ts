import { describe, expect, test } from "bun:test";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import { openDatabase } from "../adapters/db/database.ts";
import { SqliteJobQueue } from "../adapters/db/job-queue.ts";
import { SqlitePuzzleRepository } from "../adapters/db/puzzle-repository.ts";
import { MemoryRateLimiter } from "../adapters/rate-limiter.ts";
import { JobManager } from "../managers/job-manager.ts";
import { PhotoImportManager } from "../managers/photo-import-manager.ts";
import { PuzzleManager } from "../managers/puzzle-manager.ts";
import { accountDeps } from "../test-support/accounts.ts";
import { dailyDeps } from "../test-support/daily.ts";
import {
  FakeClock,
  FakePhotoReader,
  photoOf,
  sequentialIds,
  testUser,
} from "../test-support/fakes.ts";
import { healthManager } from "../test-support/health.ts";
import { submissionDeps } from "../test-support/submissions.ts";
import { createApp } from "./app.ts";
import { SESSION_COOKIE } from "./session-cookie.ts";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function setup(options: { on?: boolean } = {}) {
  const db = openDatabase(":memory:");
  const clock = new FakeClock(Date.UTC(2026, 11, 28, 12));
  const deps = accountDeps(db, clock);
  const puzzles = new PuzzleManager({
    puzzles: new SqlitePuzzleRepository(db),
    blobs: new MemoryBlobStore(),
    clock,
  });
  const jobs = new JobManager({
    jobs: new SqliteJobQueue(db),
    clock,
    newId: sequentialIds("j"),
    maxQueued: 10,
    maxPendingPerRequester: 10,
  });
  const reader = new FakePhotoReader();
  const manager = new PhotoImportManager({
    reader,
    limiter: new MemoryRateLimiter(clock),
    dailyLimit: 100,
  });
  const app = createApp({
    puzzles,
    jobs,
    ...deps,
    ...dailyDeps(db, clock, puzzles),
    health: healthManager(db, clock),
    ...submissionDeps(db, clock, puzzles, jobs),
    photoImport: (options.on ?? true) ? manager : undefined,
  });
  const logIn = async (id: string) => {
    deps.users.insert(testUser(id));
    return `${SESSION_COOKIE}=${(await deps.sessions.create(id)).token}`;
  };
  const send = (
    cookie: string | null,
    request: { query?: string; type?: string; body?: Uint8Array; site?: string } = {},
  ) => {
    const body = request.body ?? JPEG;
    return app.request(`/api/puzzle-photos?${request.query ?? "width=2&height=2"}`, {
      method: "POST",
      headers: {
        "Sec-Fetch-Site": request.site ?? "same-origin",
        "Content-Type": request.type ?? "image/jpeg",
        // As a server gets it; a `Request` made here has none.
        "Content-Length": String(body.length),
        ...(cookie === null ? {} : { Cookie: cookie }),
      },
      body,
    });
  };
  const check = (cookie: string | null) =>
    app.request("/api/puzzle-photos", { headers: cookie === null ? {} : { Cookie: cookie } });
  return { app, reader, logIn, send, check };
}

async function detail(res: Response, status: number): Promise<string | undefined> {
  expect(res.status).toBe(status);
  expect(res.headers.get("Content-Type")).toStartWith("application/problem+json");
  return ((await res.json()) as { detail?: string }).detail;
}

describe("POST /api/puzzle-photos", () => {
  test("a player gets the clues and the cells to check", async () => {
    const { reader, logIn, send } = setup();
    reader.result = photoOf("3?", ".1");
    const res = await send(await logIn("ann"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ clues: "3..1", unreadable: [1] });
    expect(reader.reads[0]).toMatchObject({ jpeg: JPEG, width: 2, height: 2 });
  });

  test("guests and other sites never reach the reader", async () => {
    const { reader, logIn, send } = setup();
    await detail(await send(null), 401);
    await detail(await send(await logIn("ann"), { site: "cross-site" }), 403);
    expect(reader.reads).toHaveLength(0);
  });

  test("bad sizes, other files and huge photos never reach the reader", async () => {
    const { reader, logIn, send } = setup();
    const ann = await logIn("ann");
    await detail(await send(ann, { query: "width=2" }), 400);
    await detail(await send(ann, { query: "width=2.5&height=2" }), 400);
    expect(await detail(await send(ann, { query: "width=21&height=20" }), 400)).toContain("400");
    await detail(await send(ann, { type: "image/png" }), 415);
    await detail(await send(ann, { body: new TextEncoder().encode("not a photo") }), 415);
    await detail(await send(ann, { body: new Uint8Array(3 * 1024 * 1024 + 1) }), 413);
    expect(reader.reads).toHaveLength(0);
  });

  test("a photo may be larger than other bodies, which stay at 64 KiB", async () => {
    const { app, logIn, send } = setup();
    const ann = await logIn("ann");
    const large = new Uint8Array(2 * 1024 * 1024);
    large.set(JPEG);
    expect((await send(ann, { body: large })).status).toBe(200);
    const other = await app.request("/api/submissions", {
      method: "POST",
      headers: { Cookie: ann, "Content-Type": "application/json" },
      body: "x".repeat(64 * 1024 + 1),
    });
    expect(other.status).toBe(413);
  });

  test("each way a read can go wrong has its own answer", async () => {
    const { reader, logIn, send } = setup();
    const ann = await logIn("ann");
    reader.result = { kind: "not-found" };
    expect(await detail(await send(ann), 422)).toContain("No Slitherlink grid");
    reader.result = photoOf("123", "321", "213");
    expect(await detail(await send(ann), 422)).toContain("don't fit a 2×2 grid");
    const { reading } = photoOf("22", "2.");
    reader.result = { kind: "read", reading: { ...reading, upright: false } };
    expect(await detail(await send(ann), 422)).toContain("Turn the photo");
    reader.result = { kind: "failed" };
    expect(await detail(await send(ann), 502)).toContain("could not be read");
    reader.result = { kind: "unavailable" };
    expect(await detail(await send(ann), 503)).toContain("right now");
  });

  test("limits answer 429 or 503 and say when to come back", async () => {
    const { reader, logIn, send } = setup();
    const ann = await logIn("ann");
    reader.held = true;
    const running = [send(ann)];
    for (const id of ["b", "c", "d"]) running.push(send(await logIn(id)));
    // Wait until all four are with the reader, five times each.
    while (reader.reads.length < 20) await Bun.sleep(1);
    expect(await detail(await send(ann), 429)).toContain("still being read");
    const busy = await send(await logIn("e"));
    expect(busy.headers.get("Retry-After")).toBe("60");
    await detail(busy, 503);
    reader.finish();
    for (const res of await Promise.all(running)) expect(res.status).toBe(200);
    reader.held = false;
    for (let i = 0; i < 9; i++) expect((await send(ann)).status).toBe(200);
    const limited = await send(ann);
    expect(limited.headers.get("Retry-After")).toBe("3600");
    await detail(limited, 429);
  });

  test("a photo that would be refused is refused before its bytes are read", async () => {
    const { app, reader, logIn, send, check } = setup();
    /** Sends a photo whose bytes never come, as a slow upload. */
    const slow = (cookie: string, headers: Record<string, string> = {}) =>
      app.request("/api/puzzle-photos?width=2&height=2", {
        method: "POST",
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": "9",
          Cookie: cookie,
          ...headers,
        },
        body: new ReadableStream(),
      });
    const ann = await logIn("ann");
    expect((await check(ann)).status).toBe(204);
    await detail(await slow(ann, { "Content-Type": "image/png" }), 415);
    await detail(await slow(ann, { "Transfer-Encoding": "chunked" }), 411);
    for (let i = 0; i < 10; i++) expect((await send(ann)).status).toBe(200);
    for (const res of [await check(ann), await slow(ann)]) {
      expect(res.headers.get("Retry-After")).toBe("3600");
      await detail(res, 429);
    }
    expect(reader.reads).toHaveLength(50);
  });

  test("a player sends one photo at a time, and may send another once that ends", async () => {
    const { app, reader, logIn, send, check } = setup();
    const ann = await logIn("ann");
    let arrive: ReadableStreamDefaultController<Uint8Array> | undefined;
    const sending = app.request("/api/puzzle-photos?width=2&height=2", {
      method: "POST",
      headers: { "Content-Type": "image/jpeg", "Content-Length": "9", Cookie: ann },
      body: new ReadableStream({
        start: (controller) => {
          arrive = controller;
        },
      }),
    });
    await Bun.sleep(5);
    for (const res of [await send(ann), await check(ann)]) {
      expect(await detail(res, 429)).toContain("still being read");
    }
    expect((await send(await logIn("ben"))).status).toBe(200);
    arrive?.error(new Error("The player left"));
    await sending;
    expect((await send(ann)).status).toBe(200);
    expect(reader.reads).toHaveLength(10);
  });

  test("asking first is for logged-in players, and counts nothing", async () => {
    const { logIn, send, check } = setup();
    await detail(await check(null), 401);
    const ann = await logIn("ann");
    for (let i = 0; i < 20; i++) expect((await check(ann)).status).toBe(204);
    expect((await send(ann)).status).toBe(200);
    const off = setup({ on: false });
    await detail(await off.check(await off.logIn("ann")), 503);
  });

  test("without a reader it answers 503, and the settings say so", async () => {
    const off = setup({ on: false });
    await detail(await off.send(await off.logIn("ann")), 503);
    const config = async (app: typeof off.app) =>
      ((await (await app.request("/api/auth/config")).json()) as { photoImport: unknown })
        .photoImport;
    expect(await config(off.app)).toBeNull();
    expect(await config(setup().app)).toEqual({ maxCells: 400 });
  });
});
