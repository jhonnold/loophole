import { describe, expect, spyOn, test } from "bun:test";
import {
  createPuzzle,
  encodeEdges,
  type Level,
  parsePuzzle,
  serializePuzzle,
  solve,
} from "@loophole/core";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import { openDatabase } from "../adapters/db/database.ts";
import { SqliteJobQueue } from "../adapters/db/job-queue.ts";
import { SqlitePuzzleRepository } from "../adapters/db/puzzle-repository.ts";
import { JobManager } from "../managers/job-manager.ts";
import { PuzzleManager } from "../managers/puzzle-manager.ts";
import { accountDeps } from "../test-support/accounts.ts";
import { dailyDeps, storeDaily } from "../test-support/daily.ts";
import { FakeClock, sequentialIds, testUser } from "../test-support/fakes.ts";
import { healthManager } from "../test-support/health.ts";
import { expectProblem, sender } from "../test-support/http.ts";
import { submissionDeps } from "../test-support/submissions.ts";
import { withWebDir } from "../test-support/web-dir.ts";
import { createApp } from "./app.ts";
import { SESSION_COOKIE } from "./session-cookie.ts";

const SOLUTION = "112211121121";

function setup(options: { webDir?: string; maxQueued?: number; maxPending?: number } = {}) {
  const db = openDatabase(":memory:");
  const clock = new FakeClock(Date.UTC(2026, 9, 25, 12));
  const repo = new SqlitePuzzleRepository(db);
  const queue = new SqliteJobQueue(db);
  const puzzles = new PuzzleManager({
    puzzles: repo,
    blobs: new MemoryBlobStore(),
    clock,
  });
  const jobs = new JobManager({
    jobs: queue,
    clock,
    newId: sequentialIds("j"),
    maxQueued: options.maxQueued ?? 10,
    maxPendingPerRequester: options.maxPending ?? 10,
  });
  const accounts = accountDeps(db, clock);
  const daily = dailyDeps(db, clock, puzzles);
  const app = createApp({
    puzzles,
    jobs,
    ...accounts,
    ...daily,
    health: healthManager(db, clock),
    ...submissionDeps(db, clock, puzzles, jobs),
    webDir: options.webDir,
  });
  const puzzleIds = sequentialIds("p");
  const savePuzzle = () =>
    puzzles.saveGenerated(puzzleIds(), {
      puzzle: serializePuzzle(
        createPuzzle(2, 2, [2, 2, 2, 2], { seed: "s", meta: { generator: "1" } }),
      ),
      solution: SOLUTION,
      steps: [],
    });
  /** A logged-in user's session cookie. */
  const logIn = async (id: string) => {
    accounts.users.insert(testUser(id));
    return `${SESSION_COOKIE}=${(await accounts.sessions.create(id)).token}`;
  };
  return {
    app,
    db,
    repo,
    queue,
    clock,
    limiter: accounts.limiter,
    puzzles,
    dailyRepo: daily.dailyRepo,
    savePuzzle,
    logIn,
  };
}

const postJson = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

describe("GET /api/health", () => {
  test("answers ok", async () => {
    const res = await setup().app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("puzzles", () => {
  test("GET /api/puzzles/{id} returns the clues and never the solution", async () => {
    const { app, savePuzzle } = setup();
    const id = await savePuzzle();
    const res = await app.request(`/api/puzzles/${id}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      id,
      puzzle: { v: 1, width: 2, height: 2, clues: "2222", seed: "s", meta: { generator: "1" } },
      origin: "generated",
      level: "hard",
      createdAt: "2026-10-25T12:00:00.000Z",
    });
    expect(text).not.toContain(SOLUTION);
    expect(text).not.toContain("solution");
  });

  test("a puzzle made below hard is served with its level, in the DTO and in meta (FR-7)", async () => {
    const { app, puzzles } = setup();
    const wire = serializePuzzle(
      createPuzzle(2, 2, [2, 2, 2, 2], { seed: "s", meta: { generator: "6", level: "easy" } }),
    );
    await puzzles.saveGenerated("easy-1", { puzzle: wire, solution: SOLUTION, steps: [] });
    const body = await (await app.request("/api/puzzles/easy-1")).json();
    expect(body).toMatchObject({
      level: "easy",
      puzzle: { meta: { generator: "6", level: "easy" } },
    });
    const list = await (await app.request("/api/puzzles")).json();
    expect(list).toMatchObject({ items: [{ id: "easy-1", level: "easy" }] });
  });

  test("GET /api/puzzles/{id} is 404 for unknown and unpublished puzzles", async () => {
    const { app, repo, savePuzzle } = setup();
    const id = await savePuzzle();
    const record = repo.get(id);
    if (record === null) throw new Error("missing");
    repo.insert({ ...record, id: "hidden", status: "unpublished" });
    await expectProblem(await app.request("/api/puzzles/nope"), 404);
    await expectProblem(await app.request("/api/puzzles/hidden"), 404);
  });

  test("GET /api/puzzles lists published puzzles, newest first, a page at a time with the total", async () => {
    const { app, clock, savePuzzle } = setup();
    const a = await savePuzzle();
    clock.advance(1000);
    const b = await savePuzzle();
    const res = await app.request("/api/puzzles?limit=1");
    expect(await res.json()).toEqual({
      items: [
        {
          id: b,
          width: 2,
          height: 2,
          clues: "2222",
          origin: "generated",
          source: "generated",
          level: "hard",
          createdAt: "2026-10-25T12:00:01.000Z",
          creatorName: null,
          daily: null,
          progress: null,
        },
      ],
      total: 2,
      levels: { easy: 0, medium: 0, hard: 2 },
    });
    const all = (await (await app.request("/api/puzzles")).json()) as { items: { id: string }[] };
    expect(all.items.map((p) => p.id)).toEqual([b, a]);
    const rest = await (await app.request("/api/puzzles?offset=1&limit=5")).json();
    expect(rest).toMatchObject({ items: [{ id: a }], total: 2 });
  });

  test("GET /api/puzzles rejects a bad limit, offset or filter", async () => {
    const { app } = setup();
    for (const [query, path] of [
      ["limit=0", "limit"],
      ["limit=101", "limit"],
      ["offset=-1", "offset"],
      ["offset=1.5", "offset"],
      ["size=31%2B", "size"],
      ["size=4-6", "size"],
      ["level=expert", "level"],
      ["kind=builtin", "kind"],
      ["status=done", "status"],
    ]) {
      const body = await expectProblem(await app.request(`/api/puzzles?${query}`), 400);
      expect([query, body.errors?.[0].path]).toEqual([query, path]);
    }
  });

  test("GET /api/puzzles filters by size and level, and names each puzzle's source", async () => {
    const { app, puzzles, clock } = setup();
    const save = async (id: string, w: number, h: number, level?: Level) => {
      clock.advance(1000);
      const puzzle = createPuzzle(w, h, undefined, level ? { meta: { level } } : {});
      await puzzles.saveGenerated(id, { puzzle: serializePuzzle(puzzle), solution: "", steps: [] });
    };
    await save("hard-40", 40, 40);
    await save("medium-10", 10, 10, "medium");
    await save("easy-12", 12, 8, "easy");
    const list = async (query: string) => {
      const body = (await (await app.request(`/api/puzzles?${query}`)).json()) as {
        items: { id: string }[];
        total: number;
      };
      return { ids: body.items.map((p) => p.id), total: body.total };
    };
    expect(await list("offset=1")).toEqual({ ids: ["medium-10", "hard-40"], total: 3 });
    expect(await (await app.request("/api/puzzles?limit=1")).json()).toMatchObject({
      items: [{ id: "easy-12", source: "generated", origin: "generated" }],
    });
    expect(await list("size=8-15")).toEqual({ ids: ["easy-12", "medium-10"], total: 2 });
    expect(await list("size=31-100")).toEqual({ ids: ["hard-40"], total: 1 });
    expect(await list("size=8-15&level=easy")).toEqual({ ids: ["easy-12"], total: 1 });
    expect(await list("level=hard")).toEqual({ ids: ["hard-40"], total: 1 });
  });

  test("GET /api/puzzles names each creator and, for a logged-in player, their progress", async () => {
    const { app, db, clock, puzzles, logIn } = setup();
    const ann = await logIn("ann");
    await logIn("bob");
    const puzzle = createPuzzle(2, 2, [2, 2, 2, 2]);
    await puzzles.saveSubmitted("made", puzzle, "hard", SOLUTION, [], "bob");
    clock.advance(1000);
    await puzzles.saveSubmitted(
      "anon",
      createPuzzle(2, 2, [2, 2, 2, -1]),
      "hard",
      SOLUTION,
      [],
      "ann",
    );
    db.query(
      "INSERT INTO progress (user_id, puzzle_id, edges, elapsed_ms, solved, assisted, version, device, created_at, updated_at) VALUES ('ann', 'made', $edges, 58000, 1, 0, 1, 'd', 0, 0)",
    ).run({ edges: SOLUTION });
    const guest = await (await app.request("/api/puzzles")).json();
    expect(guest).toMatchObject({
      items: [
        { id: "anon", source: "submitted", creatorName: "player-ann", progress: null },
        { id: "made", source: "submitted", creatorName: "player-bob", progress: null },
      ],
    });
    const mine = await (await app.request("/api/puzzles", { headers: { Cookie: ann } })).json();
    expect(mine).toMatchObject({
      items: [
        { id: "anon", progress: null },
        { progress: { solved: true, elapsedMs: 58000, edges: SOLUTION } },
      ],
    });
    const solved = await app.request("/api/puzzles?status=solved", { headers: { Cookie: ann } });
    expect(await solved.json()).toMatchObject({ items: [{ id: "made" }], total: 1 });
    const fresh = await app.request("/api/puzzles?status=not-started", {
      headers: { Cookie: ann },
    });
    expect(await fresh.json()).toMatchObject({ items: [{ id: "anon" }], total: 1 });
    const own = await app.request("/api/puzzles?kind=mine", { headers: { Cookie: ann } });
    expect(await own.json()).toMatchObject({ items: [{ id: "anon" }], total: 1 });
  });

  test("GET /api/puzzles with status or kind=mine is 401 for a guest", async () => {
    const { app } = setup();
    const body = await expectProblem(await app.request("/api/puzzles?status=solved"), 401);
    expect(body.detail).toBe("Log in to filter by status.");
    const mine = await expectProblem(await app.request("/api/puzzles?kind=mine"), 401);
    expect(mine.detail).toBe("Log in to see your own puzzles.");
  });

  test("a daily joins GET /api/puzzles at 00:00 UTC after its day, not before (FR-32)", async () => {
    const { app, clock, puzzles, dailyRepo } = setup();
    await storeDaily(dailyRepo, puzzles, "2026-10-25", "today");
    const list = async () => (await app.request("/api/puzzles")).text();
    clock.advance(12 * 3_600_000 - 1);
    expect(JSON.parse(await list())).toMatchObject({ items: [], total: 0 });
    expect(await list()).not.toContain("2222");
    clock.advance(1);
    expect(JSON.parse(await list())).toMatchObject({
      items: [{ id: "today", clues: "2222", daily: { day: "2026-10-25", size: 5 } }],
      total: 1,
    });
  });
});

describe("POST /api/puzzles/{id}/hint", () => {
  test("answers with the next step, in wire shape", async () => {
    const { app, savePuzzle } = setup();
    const id = await savePuzzle();
    const res = await app.request(`/api/puzzles/${id}/hint`, postJson({ edges: "000000000000" }));
    expect(res.status).toBe(200);
    type Changes = { changes: { edge: number; state: string }[] };
    const body = (await res.json()) as { kind: string; before: Changes[] } & Changes;
    expect(body.kind).toBe("step");
    expect(body.changes.some((c) => c.state === "line")).toBe(true);
    for (const { changes } of [...body.before, body]) {
      for (const { edge, state } of changes) {
        expect(state).toBe(SOLUTION[edge] === "1" ? "line" : "cross");
      }
    }
  });

  test("sends a lookahead step's probe, in wire shape", async () => {
    // A 0 in the top-left corner of a 2×2: lookahead draws the first line. Crossed instead, the
    // edge leaves dead ends all round and no line anywhere.
    const { app, puzzles } = setup();
    const p = parsePuzzle({ v: 1, width: 2, height: 2, clues: "0...", meta: { generator: "1" } });
    await puzzles.saveGenerated("p0", {
      puzzle: serializePuzzle(p),
      solution: "222121222211",
      steps: [],
    });
    const res = await app.request("/api/puzzles/p0/hint", postJson({ edges: "000000000000" }));
    const body = (await res.json()) as { rule: string; probe: unknown };
    expect(body.rule).toBe("lookahead");
    expect(body.probe).toEqual({
      assumed: { edge: 3, state: "cross" },
      steps: [
        { rule: "dot-dead-end", changes: [{ edge: 10, state: "cross" }], cells: [], dots: [4] },
        { rule: "dot-dead-end", changes: [{ edge: 11, state: "cross" }], cells: [], dots: [5] },
        { rule: "dot-dead-end", changes: [{ edge: 5, state: "cross" }], cells: [], dots: [7] },
      ],
      contradiction: { kind: "no-loop", edge: null, cells: [], dots: [], edges: [] },
    });
  });

  test("sends a colouring step's sides, in wire shape", async () => {
    // core's hint tests: the 10×10 hard puzzle from seed "side-188", just before a "Sides around a 3".
    const { app, puzzles } = setup();
    const p = parsePuzzle({
      v: 1,
      width: 10,
      height: 10,
      clues:
        "222..223.03.3..2.21..2...13..1.....2.12233..23.3.2..........3..10.......111.2.10..222...3.3......1..",
      meta: { generator: "7" },
    });
    await puzzles.saveGenerated("p10", {
      puzzle: serializePuzzle(p),
      solution: encodeEdges(solve(p).edges),
      steps: [],
    });
    const edges =
      "0110112122000012222210101222220000121211000121211200021101220002200021000220002200200000120000000000100000000000200211122100021111220000021112202002122221101012112110200200011100012200020002020002220001000001010000000000";
    const res = await app.request("/api/puzzles/p10/hint", postJson({ edges }));
    const body = (await res.json()) as { rule: string; sides: unknown };
    expect(body.rule).toBe("colour-3");
    expect(body.sides).toEqual({
      cells: [
        { cell: 2, group: 0, flip: true },
        { cell: 4, group: 0, flip: true },
        { cell: 11, group: 1, flip: false },
        { cell: 12, group: 1, flip: true },
        { cell: 13, group: 0, flip: false },
        { cell: 14, group: 0, flip: false },
      ],
      edges: [2, 4, 14, 125],
      known: [{ a: 2, b: 13, same: false, clue: null }],
      forced: [{ a: 12, b: 11, same: false, clue: 12 }],
    });
  });

  test("points out a wrong mark and never sends the solution", async () => {
    const { app, savePuzzle } = setup();
    const id = await savePuzzle();
    const res = await app.request(`/api/puzzles/${id}/hint`, postJson({ edges: "200000000000" }));
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ kind: "mistake", edge: 0, count: 1 });
    expect(text).not.toContain(SOLUTION);
  });

  test("rejects a board of the wrong size, bad characters and unknown fields", async () => {
    const { app, savePuzzle } = setup();
    const id = await savePuzzle();
    const url = `/api/puzzles/${id}/hint`;
    const short = await expectProblem(await app.request(url, postJson({ edges: "000" })), 400);
    expect(short.detail).toContain("expected 12 characters");
    await expectProblem(await app.request(url, postJson({ edges: "00000000000x" })), 400);
    await expectProblem(await app.request(url, postJson({ edges: "0", extra: 1 })), 400);
  });

  test("is 404 for an unknown puzzle", async () => {
    const { app } = setup();
    await expectProblem(await app.request("/api/puzzles/nope/hint", postJson({ edges: "" })), 404);
  });

  test("refuses a POST from another site (CSRF protection)", async () => {
    const { app, savePuzzle } = setup();
    const id = await savePuzzle();
    const res = await app.request(`/api/puzzles/${id}/hint`, {
      ...postJson({ edges: "000000000000" }),
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "cross-site" },
    });
    await expectProblem(res, 403);
  });
});

describe("jobs", () => {
  test("POST /api/jobs/generate queues a job and points at it", async () => {
    const { app, queue } = setup();
    const res = await app.request(
      "/api/jobs/generate",
      postJson({ width: 10, height: 7, seed: "x" }),
    );
    expect(res.status).toBe(202);
    expect(res.headers.get("Location")).toBe("/api/jobs/j-1");
    expect(await res.json()).toEqual({
      id: "j-1",
      kind: "generate",
      status: "queued",
      progress: 0,
      result: null,
      error: null,
      createdAt: "2026-10-25T12:00:00.000Z",
      startedAt: null,
      finishedAt: null,
    });
    expect(queue.get("j-1")).toMatchObject({
      input: { width: 10, height: 7, seed: "x", level: "hard" },
      requester: "ip:unknown",
    });
  });

  test("POST /api/jobs/generate takes a level (FR-7)", async () => {
    const { app, queue } = setup();
    const res = await app.request(
      "/api/jobs/generate",
      postJson({ width: 7, height: 7, level: "medium" }),
    );
    expect(res.status).toBe(202);
    expect(queue.get("j-2")?.input).toMatchObject({ width: 7, height: 7, level: "medium" });
  });

  test("POST /api/jobs/generate is 429 once a requester has the most generations pending", async () => {
    const { app, logIn } = setup({ maxPending: 2 });
    const from = (address: string, cookie?: string) => {
      const init = postJson({ width: 5, height: 5 });
      const headers = cookie === undefined ? init.headers : { ...init.headers, Cookie: cookie };
      return app.request(
        "/api/jobs/generate",
        { ...init, headers },
        {
          requestIP: () => ({ address }),
        },
      );
    };
    expect((await from("198.51.100.7")).status).toBe(202);
    expect((await from("198.51.100.7")).status).toBe(202);
    const refused = await expectProblem(await from("198.51.100.7"), 429);
    expect(refused.title).toBe("Too many generations in progress");
    // Another address, and a logged-in player behind the same address, each have their own cap.
    expect((await from("203.0.113.9")).status).toBe(202);
    const cookie = await logIn("u1");
    expect((await from("198.51.100.7", cookie)).status).toBe(202);
    expect((await from("198.51.100.7", cookie)).status).toBe(202);
    await expectProblem(await from("198.51.100.7", cookie), 429);
  });

  test("POST /api/jobs/generate validates the body", async () => {
    const { app } = setup();
    for (const body of [
      { width: 0, height: 5 },
      { width: 101, height: 5 },
      { width: 5.5, height: 5 },
      { width: 5 },
      { width: 5, height: 5, seed: "" },
      { width: 5, height: 5, seed: "x".repeat(129) },
      { width: 5, height: 5, extra: true },
      { width: 5, height: 5, level: "expert" },
      { width: 19, height: 38 },
      { width: 100, height: 100 },
    ]) {
      const problem = await expectProblem(
        await app.request("/api/jobs/generate", postJson(body)),
        400,
      );
      expect(problem.errors?.length).toBeGreaterThan(0);
    }
    await expectProblem(await app.request("/api/jobs/generate", postJson("{not json")), 400);
  });

  test("POST /api/jobs/generate takes up to 720 cells (FR-7)", async () => {
    const { app } = setup();
    for (const [width, height] of [
      [20, 36],
      [36, 20],
      [100, 7],
    ]) {
      const res = await app.request("/api/jobs/generate", postJson({ width, height }));
      expect(res.status).toBe(202);
    }
  });

  test("POST /api/jobs/generate refuses bodies over 64 KiB and non-JSON bodies", async () => {
    const { app, queue } = setup();
    const big = JSON.stringify({ width: 5, height: 5, seed: "s", pad: "x".repeat(100 * 1024) });
    await expectProblem(await app.request("/api/jobs/generate", postJson(big)), 413);
    const text = { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" };
    await expectProblem(await app.request("/api/jobs/generate", text), 415);
    expect(queue.countQueued()).toBe(0);
  });

  test("ids longer than 64 characters are 400 problems", async () => {
    const { app } = setup();
    const long = "x".repeat(65);
    await expectProblem(await app.request(`/api/puzzles/${long}`), 400);
    await expectProblem(await app.request(`/api/jobs/${long}`), 400);
  });

  test("POST /api/jobs/generate is 503 when the queue is full", async () => {
    const { app } = setup({ maxQueued: 1 });
    await app.request("/api/jobs/generate", postJson({ width: 5, height: 5 }));
    await expectProblem(
      await app.request("/api/jobs/generate", postJson({ width: 5, height: 5 })),
      503,
    );
  });

  test("GET /api/jobs/{id} reports progress and the puzzle id when done", async () => {
    const { app, queue, clock } = setup();
    await app.request("/api/jobs/generate", postJson({ width: 5, height: 5, seed: "x" }));
    queue.claimNext("w", clock.now());
    queue.setProgress("j-1", "w", 0.5, clock.now());
    expect(await (await app.request("/api/jobs/j-1")).json()).toMatchObject({
      status: "running",
      progress: 0.5,
      startedAt: "2026-10-25T12:00:00.000Z",
    });
    queue.finish(
      "j-1",
      "w",
      { status: "done", result: { kind: "generate", puzzleId: "p-9" } },
      clock.now(),
    );
    expect(await (await app.request("/api/jobs/j-1")).json()).toMatchObject({
      status: "done",
      progress: 1,
      result: { puzzleId: "p-9" },
    });
    await expectProblem(await app.request("/api/jobs/nope"), 404);
  });
});

describe("limits per address (NFR-4)", () => {
  /** Sends the request `times` times and expects `status` each time. */
  async function answers(status: number, send: () => Response | Promise<Response>, times: number) {
    for (let n = 0; n < times; n++) expect((await send()).status).toBe(status);
  }

  test("hints: 30 a minute", async () => {
    const { app, clock, savePuzzle } = setup();
    const id = await savePuzzle();
    const send = sender(app);
    const hint = (address?: string) =>
      send("POST", `/api/puzzles/${id}/hint`, { edges: "000000000000" }, { address });
    await answers(200, hint, 30);
    const refused = await hint();
    await expectProblem(refused, 429, "Too many requests");
    expect(refused.headers.get("Retry-After")).toBe("60");
    expect((await hint("203.0.113.9")).status).toBe(200);
    expect((await send("GET", `/api/puzzles/${id}`)).status).toBe(200);
    clock.advance(60_000);
    expect((await hint()).status).toBe(200);
  });

  test("generations: 30 an hour, also when none is waiting", async () => {
    const { app, clock } = setup({ maxQueued: 100, maxPending: 100 });
    const send = sender(app);
    const generate = (address?: string) =>
      send("POST", "/api/jobs/generate", { width: 5, height: 5 }, { address });
    await answers(202, generate, 30);
    const refused = await generate();
    await expectProblem(refused, 429, "Too many requests");
    expect(refused.headers.get("Retry-After")).toBe("3600");
    expect((await generate("203.0.113.9")).status).toBe(202);
    clock.advance(60 * 60_000);
    expect((await generate()).status).toBe(202);
  });

  test("what another site makes a browser send doesn't use up hints or generations", async () => {
    const { app, savePuzzle } = setup();
    const send = sender(app);
    const headers = { "Sec-Fetch-Site": "cross-site" };
    const paths = [`/api/puzzles/${await savePuzzle()}/hint`, "/api/jobs/generate"];
    for (const path of paths) {
      await answers(403, () => send("POST", path, {}, { headers }), 30);
      await answers(404, () => send("GET", path, undefined, { headers }), 30);
    }
    expect((await send("POST", paths[0], { edges: "000000000000" })).status).toBe(200);
    expect((await send("POST", paths[1], { width: 5, height: 5 })).status).toBe(202);
  });

  test("the whole API: 600 a minute, whatever the route; pages aren't counted", async () => {
    await withWebDir(async (webDir) => {
      const { app } = setup({ webDir });
      const send = sender(app);
      const get = (path: string, address?: string) => send("GET", path, undefined, { address });
      await answers(200, () => get("/"), 5);
      await answers(200, () => get("/api/health"), 300);
      await answers(404, () => get("/api/nothing"), 300);
      await expectProblem(await get("/api/puzzles"), 429, "Too many requests");
      expect((await get("/")).status).toBe(200);
      expect((await get("/api/puzzles", "203.0.113.9")).status).toBe(200);
    });
  });

  test("traffic is counted apart from logins", async () => {
    const { app, limiter } = setup();
    const send = sender(app);
    await send("GET", "/api/puzzles");
    expect(limiter.size).toBe(0);
    await send("POST", "/api/auth/login", { username: "nobody", password: "hunter22" });
    expect(limiter.size).toBeGreaterThan(0);
  });
});

describe("security headers (NFR-4)", () => {
  test("are on pages, files, API answers and every kind of error", async () => {
    await withWebDir(async (webDir) => {
      const { app, puzzles } = setup({ webDir });
      const expectHeaders = (res: Response, status: number) => {
        expect(res.status).toBe(status);
        expect(res.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
        expect(res.headers.get("X-Frame-Options")).toBe("DENY");
        expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
        expect(res.headers.get("Referrer-Policy")).toBe("same-origin");
        expect(res.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
      };
      expectHeaders(await app.request("/"), 200);
      expectHeaders(await app.request("/puzzles"), 200);
      expectHeaders(await app.request("/login"), 200);
      expectHeaders(await app.request("/play/abc"), 404);
      expectHeaders(await app.request("/robots.txt"), 200);
      expectHeaders(await app.request("/api/puzzles"), 200);
      expectHeaders(await app.request("/api/nothing"), 404);
      spyOn(puzzles, "listLibrary").mockImplementation(() => {
        throw new Error("broken on purpose");
      });
      const quiet = spyOn(console, "error").mockImplementation(() => {});
      try {
        expectHeaders(await app.request("/api/puzzles"), 500);
      } finally {
        quiet.mockRestore();
      }
      for (let n = 0; n < 600; n++) await app.request("/api/health");
      expectHeaders(await app.request("/api/health"), 429);
    });
  });
});

describe("other paths", () => {
  test("unknown API paths are 404 problems", async () => {
    await expectProblem(await setup().app.request("/api/nothing"), 404);
    await expectProblem(await setup().app.request("/elsewhere"), 404);
  });

  test("serves the web app's files, its prerendered pages and the shell for the rest", async () => {
    await withWebDir(async (webDir) => {
      const { app } = setup({ webDir });
      expect(await (await app.request("/robots.txt")).text()).toBe("User-agent: *");
      expect(await (await app.request("/")).text()).toBe("<html>home</html>");
      expect(await (await app.request("/puzzles?level=hard")).text()).toBe("<html>puzzles</html>");
      expect(await (await app.request("/nested/page")).text()).toBe("<html>nested</html>");
      expect(await (await app.request("/login")).text()).toContain("app</html>");
      await expectProblem(await app.request("/api/nothing"), 404);
    });
  });

  test("a page's address has no slash at its end", async () => {
    await withWebDir(async (webDir) => {
      const { app, savePuzzle } = setup({ webDir });
      const id = await savePuzzle();
      for (const path of ["/puzzles", "/login", `/play/${id}`]) {
        const res = await app.request(`${path}/?a=1`);
        expect(res.status).toBe(301);
        expect(res.headers.get("Location")).toBe(`${path}?a=1`);
      }
      for (const path of ["/nowhere/", "//elsewhere.test/", "/play/nope/"]) {
        expect((await app.request(path)).status).toBe(404);
      }
    });
  });

  test("a file that isn't there is a 404, not the web app", async () => {
    await withWebDir(async (webDir) => {
      const { app } = setup({ webDir });
      const missing = [
        "/.env",
        "/.git/config",
        "/wp-login.php",
        "/api.json",
        "/play/abc.js",
        "/%2eenv",
        "/%00",
        "/play/a%00b",
        `/${"a".repeat(5000)}`,
        "/_app/immutable/gone.js",
      ];
      for (const path of missing) await expectProblem(await app.request(path), 404);
    });
  });

  test("long paths of dots don't hold up the API", async () => {
    await withWebDir(async (webDir) => {
      const { app } = setup({ webDir });
      const start = performance.now();
      for (let i = 0; i < 20; i++) await app.request(`/a${".".repeat(15_500)}//b`);
      expect(performance.now() - start).toBeLessThan(200);
    });
  });

  test("an API body sent in chunks is refused before it is read", async () => {
    const res = await setup().app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Transfer-Encoding": "chunked" },
      body: new ReadableStream(), // whose bytes never come
    });
    await expectProblem(res, 411);
  });

  test("browsers keep the files named by their content, and ask again for the page", async () => {
    await withWebDir(async (webDir) => {
      const { app } = setup({ webDir });
      const cacheControl = async (path: string) =>
        (await app.request(path)).headers.get("Cache-Control");
      expect(await cacheControl("/_app/immutable/start.B2xq.js")).toBe(
        "public, max-age=31536000, immutable",
      );
      for (const path of ["/", "/puzzles", "/login", "/robots.txt", "/_app/immutable/gone.js"]) {
        expect(await cacheControl(path)).toBeNull();
      }
    });
  });
});
