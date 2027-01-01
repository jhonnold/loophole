import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Hook } from "@hono/zod-openapi";
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import {
  type Deduction,
  type EdgeChange,
  EdgeState,
  type Hint,
  NONE,
  type SideFact,
  type SideProof,
  type Step,
  serializePuzzle,
} from "@loophole/core";
import type { Context, Env, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { serveStatic } from "hono/bun";
import { HTTPException } from "hono/http-exception";
import { type Job, type LibraryEntry, type PuzzleRecord, puzzleSource } from "../domain.ts";
import {
  AttemptNotFoundError,
  AwaitingApprovalError,
  DailyEndedError,
  DailyNotFoundError,
  InvalidBoardError,
  InvalidCredentialsError,
  InvalidTokenError,
  PhotoBusyError,
  PhotoCancelledError,
  PhotoInProgressError,
  PhotoNotFoundError,
  PhotoReaderUnavailableError,
  PhotoReadFailedError,
  PhotoSidewaysError,
  PhotoWrongSizeError,
  PuzzleNotFoundError,
  QueueFullError,
  RateLimitedError,
  TooManyPendingJobsError,
  UsernameNotAllowedError,
  UsernameTakenError,
  WaitingListFullError,
  WrongSolutionError,
} from "../managers/errors.ts";
import type { HintManager } from "../managers/hint-manager.ts";
import type { JobManager } from "../managers/job-manager.ts";
import type { ProgressManager } from "../managers/progress-manager.ts";
import type { PuzzleManager } from "../managers/puzzle-manager.ts";
import type { ApiMetrics, RateLimiter, RateRule } from "../ports.ts";
import { type AccountRouteDeps, registerAccountRoutes } from "./accounts.ts";
import { registerAdminAccountRoutes } from "./admin-accounts.ts";
import { adminsOnly } from "./admins-only.ts";
import { addressLimits, clientKey } from "./client-address.ts";
import { sameOriginOnly } from "./csrf.ts";
import { type DailyRouteDeps, registerDailyRoutes } from "./daily.ts";
import { type HealthRouteDeps, registerHealthRoutes } from "./health.ts";
import { observe } from "./observe.ts";
import { type PageDeps, pageInfo, withHead } from "./pages.ts";
import { MAX_PHOTO_BYTES, PHOTO_PATH, type PhotoRouteDeps, registerPhotoRoutes } from "./photos.ts";
import { problem, problemResponse, tooManyRequests } from "./problem.ts";
import { registerProgressRoutes } from "./progress.ts";
import { type ReportRouteDeps, registerReportRoutes } from "./reports.ts";
import {
  GenerateRequestSchema,
  HealthSchema,
  HintRequestSchema,
  HintSchema,
  IdParamSchema,
  JobSchema,
  PuzzleListQuerySchema,
  PuzzleListSchema,
  PuzzleSchema,
} from "./schemas.ts";
import { securityHeaders } from "./security-headers.ts";
import { currentUser } from "./session-cookie.ts";
import { registerSubmissionRoutes, type SubmissionRouteDeps } from "./submissions.ts";

export interface AppDeps
  extends AccountRouteDeps,
    SubmissionRouteDeps,
    ReportRouteDeps,
    DailyRouteDeps,
    PhotoRouteDeps,
    HealthRouteDeps {
  readonly puzzles: PuzzleManager;
  readonly jobs: JobManager;
  readonly hints: HintManager;
  readonly progress: ProgressManager;
  /**
   * Counts every API request by address. Its own limiter: ordinary traffic must not push the login
   * and sign-up counts out of the other one.
   */
  readonly trafficLimiter: RateLimiter;
  /** Folder of the built web app to serve at `/`, with `200.html` for pages that have no file. */
  readonly webDir?: string;
  /** Request counts and auth failures for monitoring; route tests leave it out. */
  readonly metrics?: ApiMetrics;
  /** Log a line for every answered request (the API process turns it on). */
  readonly accessLog?: boolean;
}

const NO_METRICS: ApiMetrics = { request() {}, authFailure() {} };

/**
 * Largest request body the API reads, photos aside. Leaves room for a 100×100 puzzle (about 10 KB).
 */
const MAX_BODY_BYTES = 64 * 1024;

const MINUTE = 60_000;

/**
 * Limits per client address (NFR-4), beside those on the account routes. Several players can share
 * an address, and a page that waits for a puzzle asks once a second.
 */
const API_LIMIT: RateRule = { limit: 600, windowMs: MINUTE };
/** A hint can take the API's only thread for up to `HINT_TIME_LIMIT_MS`. */
const HINT_LIMIT: RateRule = { limit: 30, windowMs: MINUTE };
/** Every puzzle made stays in the library. */
const GENERATE_LIMIT: RateRule = { limit: 30, windowMs: 60 * MINUTE };

/** Longest path looked up as a file; the web app has none near it. */
const MAX_FILE_PATH = 1024;

/** Vite names these files by their content, so a browser never has to ask for one again. */
const HASHED_FILES = "/_app/immutable/";

const healthRoute = createRoute({
  method: "get",
  path: "/api/health",
  summary: "Liveness check",
  responses: {
    200: {
      description: "The API is up.",
      content: { "application/json": { schema: HealthSchema } },
    },
  },
});

const listPuzzlesRoute = createRoute({
  method: "get",
  path: "/api/puzzles",
  summary: "The puzzle library: published puzzles, newest first, filtered and a page at a time",
  description:
    "Generated and player-made puzzles, and daily puzzles once their day is over. For a logged-in player each puzzle carries their saved progress, and `status` filters by it.",
  request: { query: PuzzleListQuerySchema },
  responses: {
    200: { description: "Puzzles.", content: { "application/json": { schema: PuzzleListSchema } } },
    400: problemResponse("Invalid query."),
    401: problemResponse("`status` or `kind=mine` was given without a login."),
  },
});

const getPuzzleRoute = createRoute({
  method: "get",
  path: "/api/puzzles/{id}",
  summary: "A published puzzle's clues (never its solution)",
  request: { params: IdParamSchema },
  responses: {
    200: { description: "The puzzle.", content: { "application/json": { schema: PuzzleSchema } } },
    400: problemResponse("Invalid id."),
    404: problemResponse("No published puzzle with this id (admins also get unpublished ones)."),
  },
});

const hintRoute = createRoute({
  method: "post",
  path: "/api/puzzles/{id}/hint",
  summary: "The next hint for a player's board",
  description:
    "Works from the player's marks and the stored solution, which is never sent (PRD FR-12, FR-25). For a logged-in player, it marks their ranked attempt at the puzzle as assisted.",
  request: {
    params: IdParamSchema,
    body: { required: true, content: { "application/json": { schema: HintRequestSchema } } },
  },
  responses: {
    200: { description: "The hint.", content: { "application/json": { schema: HintSchema } } },
    400: problemResponse("Invalid id, or a board that does not fit the puzzle."),
    404: problemResponse("No published puzzle with this id."),
    413: problemResponse("Request body larger than 64 KiB."),
    403: problemResponse("Sent from another site (CSRF protection)."),
    415: problemResponse("Request body is not JSON."),
    429: problemResponse("Too many hints from this address; `Retry-After` says when to try again."),
  },
});

const generateRoute = createRoute({
  method: "post",
  path: "/api/jobs/generate",
  summary: "Queue a puzzle generation",
  description:
    "Generation runs in the background; poll the returned job until it is done. Each player (or, for guests, each address) may have a few generations waiting or running at once.",
  request: {
    body: { required: true, content: { "application/json": { schema: GenerateRequestSchema } } },
  },
  responses: {
    202: {
      description: "Queued. `Location` points at the job.",
      content: { "application/json": { schema: JobSchema } },
    },
    400: problemResponse("Invalid request body."),
    413: problemResponse("Request body larger than 64 KiB."),
    415: problemResponse("Request body is not JSON."),
    403: problemResponse("Sent from another site (CSRF protection)."),
    429: problemResponse(
      "This player or address already has as many generations waiting or running as allowed, or the address asked for too many in the last hour (then with `Retry-After`).",
    ),
    503: problemResponse("Too many jobs waiting; try again later."),
  },
});

const getJobRoute = createRoute({
  method: "get",
  path: "/api/jobs/{id}",
  summary: "A job's status, progress and result",
  request: { params: IdParamSchema },
  responses: {
    200: { description: "The job.", content: { "application/json": { schema: JobSchema } } },
    400: problemResponse("Invalid id."),
    404: problemResponse("No job with this id."),
  },
});

/** Turns zod validation failures into 400 problem responses. */
const validationHook: Hook<unknown, Env, string, unknown> = (result, c) => {
  if (result.success) return;
  const errors = result.error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return problem(c, 400, "Invalid request", {
    detail: errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message)).join("; "),
    errors,
  });
};

/** The HTTP API: routes translate between wire shapes and domain types; managers do the work. */
export function createApp(deps: AppDeps): OpenAPIHono {
  const { puzzles, jobs, hints } = deps;
  const metrics = deps.metrics ?? NO_METRICS;
  const app = new OpenAPIHono({ defaultHook: validationHook });

  app.use("*", observe(metrics, deps.accessLog ?? false));
  app.use("*", securityHeaders());
  const limitAddress = addressLimits(deps.trafficLimiter, deps.trustProxy);
  app.use("/api/*", limitAddress("api", API_LIMIT));
  const limitBody = (maxSize: number) =>
    bodyLimit({ maxSize, onError: (c) => problem(c, 413, "Request body too large") });
  const limitJson = limitBody(MAX_BODY_BYTES);
  const limitPhoto = limitBody(MAX_PHOTO_BYTES);
  app.use("/api/*", requireLength);
  app.use("/api/*", (c, next) => (c.req.path === PHOTO_PATH ? limitPhoto : limitJson)(c, next));
  app.use("/api/*", sameOriginOnly(metrics));
  // After the check above and for POST only, so that another site can't use up a visitor's share.
  app.post("/api/puzzles/:id/hint", limitAddress("hint", HINT_LIMIT));
  app.post("/api/jobs/generate", limitAddress("generate", GENERATE_LIMIT));
  app.use("/api/admin/*", adminsOnly(deps.sessions));

  app.openapi(healthRoute, (c) => c.json({ status: "ok" as const }, 200));

  app.openapi(listPuzzlesRoute, async (c) => {
    const query = c.req.valid("query");
    const user = await currentUser(c, deps.sessions);
    if (user === null && query.status !== undefined) {
      return problem(c, 401, "Not logged in", { detail: "Log in to filter by status." });
    }
    if (user === null && query.kind === "mine") {
      return problem(c, 401, "Not logged in", { detail: "Log in to see your own puzzles." });
    }
    const page = puzzles.listLibrary({ ...query, viewerId: user?.id ?? null });
    return c.json({ ...page, items: page.items.map(toPuzzleSummary) }, 200);
  });

  app.openapi(getPuzzleRoute, async (c) => {
    const id = c.req.valid("param").id;
    let record = puzzles.get(id);
    // Admins can still open an unpublished puzzle, to review it (PRD FR-28).
    if (record === null && (await currentUser(c, deps.sessions))?.isAdmin) {
      record = puzzles.getAny(id);
    }
    if (record === null) return problem(c, 404, "Puzzle not found");
    return c.json(toPuzzleDto(record), 200);
  });

  app.openapi(hintRoute, async (c) => {
    const user = await currentUser(c, deps.sessions);
    const { id } = c.req.valid("param");
    const hint = await hints.hint(id, c.req.valid("json").edges, user?.id ?? null);
    if (hint === null) return problem(c, 404, "Puzzle not found");
    return c.json(toHintDto(hint), 200);
  });

  app.openapi(generateRoute, async (c) => {
    const user = await currentUser(c, deps.sessions);
    const requester = user === null ? `ip:${clientKey(c, deps.trustProxy)}` : `user:${user.id}`;
    const job = jobs.enqueueGenerate(c.req.valid("json"), requester);
    c.header("Location", `/api/jobs/${job.id}`);
    return c.json(toJobDto(job), 202);
  });

  app.openapi(getJobRoute, (c) => {
    const job = jobs.get(c.req.valid("param").id);
    if (job === null) return problem(c, 404, "Job not found");
    return c.json(toJobDto(job), 200);
  });

  registerAccountRoutes(app, deps);
  registerAdminAccountRoutes(app, deps);
  registerProgressRoutes(app, deps);
  registerSubmissionRoutes(app, deps);
  registerPhotoRoutes(app, deps);
  registerReportRoutes(app, deps);
  registerDailyRoutes(app, deps);
  registerHealthRoutes(app, deps);

  app.all("/api/*", (c) => problem(c, 404, "Not found"));

  if (deps.webDir !== undefined) serveWebApp(app, deps.webDir, deps);

  app.notFound((c) => problem(c, 404, "Not found"));

  app.onError((err, c) => {
    if (err instanceof QueueFullError)
      return problem(c, 503, "Queue full", { detail: err.message });
    if (err instanceof TooManyPendingJobsError)
      return problem(c, 429, "Too many generations in progress", { detail: err.message });
    if (err instanceof InvalidBoardError)
      return problem(c, 400, "Invalid board", { detail: err.message });
    if (err instanceof PuzzleNotFoundError)
      return problem(c, 404, "Puzzle not found", { detail: err.message });
    if (err instanceof InvalidCredentialsError) {
      metrics.authFailure("login");
      return problem(c, 401, "Wrong username or password", { detail: err.message });
    }
    if (err instanceof AwaitingApprovalError)
      return problem(c, 403, "Waiting for approval", { detail: err.message });
    if (err instanceof WaitingListFullError)
      return problem(c, 503, "Waiting list full", { detail: err.message });
    if (err instanceof UsernameNotAllowedError)
      return problem(c, 400, "Username not allowed", { detail: err.message });
    if (err instanceof UsernameTakenError)
      return problem(c, 409, "Username taken", { detail: err.message });
    if (err instanceof InvalidTokenError) {
      metrics.authFailure("link");
      return problem(c, 400, "Invalid or expired link", { detail: err.message });
    }
    if (err instanceof DailyNotFoundError)
      return problem(c, 404, "Daily puzzle not found", { detail: err.message });
    if (err instanceof DailyEndedError)
      return problem(c, 409, "Daily is over", { detail: err.message });
    if (err instanceof AttemptNotFoundError)
      return problem(c, 404, "Attempt not found", { detail: err.message });
    if (err instanceof WrongSolutionError)
      return problem(c, 400, "Not the solution", { detail: err.message });
    if (err instanceof PhotoInProgressError)
      return problem(c, 429, "Photo still being read", { detail: err.message });
    if (err instanceof PhotoBusyError) {
      c.header("Retry-After", "60");
      return problem(c, 503, "Photo reader busy", { detail: err.message });
    }
    if (err instanceof PhotoNotFoundError)
      return problem(c, 422, "No grid found", { detail: err.message });
    if (err instanceof PhotoSidewaysError)
      return problem(c, 422, "Photo turned", { detail: err.message });
    if (err instanceof PhotoWrongSizeError)
      return problem(c, 422, "Another grid size", { detail: err.message });
    if (err instanceof PhotoReadFailedError)
      return problem(c, 502, "Photo not read", { detail: err.message });
    // Nobody waits for this answer; as a 4xx it doesn't count as a server error.
    if (err instanceof PhotoCancelledError)
      return problem(c, 400, "Photo reading cancelled", { detail: err.message });
    if (err instanceof PhotoReaderUnavailableError)
      return problem(c, 503, "Photo reading unavailable", { detail: err.message });
    if (err instanceof RateLimitedError) return tooManyRequests(c, err.retryAfterMs);
    if (err instanceof HTTPException) return problem(c, err.status, err.message);
    console.error(err);
    return problem(c, 500, "Internal server error");
  });

  return app;
}

/**
 * Refuses a body sent in chunks, which has no `Content-Length`: to measure one, the body limit takes
 * in all of it before anything else is checked, and holding it costs several times its size.
 * Browsers always send the length.
 */
const requireLength: MiddlewareHandler = async (c, next) =>
  c.req.raw.headers.has("Transfer-Encoding") ? problem(c, 411, "Length required") : next();

/** The page the web app renders in the browser; every address without a file of its own gets it. */
const SHELL = "200.html";

/** Serves the built web app: its files, its prerendered pages (`/puzzles` is puzzles.html) and the shell. */
function serveWebApp(app: OpenAPIHono, root: string, deps: PageDeps): void {
  const shell = readFileSync(join(root, SHELL), "utf8");
  const prerendered = new Set(
    readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".html") && name !== SHELL && name !== "index.html")
      .map((name) => `/${name.slice(0, -".html".length)}`),
  );

  app.use("*", async (c, next) => (canBeFile(c.req.path) ? next() : c.notFound()));
  app.use("*", serveStatic({ root, onFound: cacheHashedFiles }));
  app.get("*", (c, next) => (asksForFile(c.req.path) ? c.notFound() : next()));
  const servePage = serveStatic({ root, rewriteRequestPath: (path) => `${path}.html` });
  app.get("*", async (c, next) => {
    const { path } = c.req;
    if (prerendered.has(path)) return servePage(c, next);
    // One address per page. Only for pages that exist, so it can't send anyone to another site.
    const bare = path.slice(0, -1);
    if (path.endsWith("/") && (prerendered.has(bare) || pageInfo(bare, deps).status === 200)) {
      return c.redirect(bare + new URL(c.req.url).search, 301);
    }
    const page = pageInfo(path, deps);
    return c.html(withHead(shell, page), page.status);
  });
}

/** Looking up a name with a NUL, or one too long for the file system, throws. */
function canBeFile(path: string): boolean {
  return path.length <= MAX_FILE_PATH && !path.includes("\0");
}

/**
 * Whether a path asks for a file: a name with an extension, or a dot file. None of the web app's
 * pages has one, so if the file isn't there the answer is 404. The proxy's CrowdSec knows
 * vulnerability scanners by the 404s they collect.
 */
function asksForFile(path: string): boolean {
  return path.includes("/.") || path.includes(".", path.lastIndexOf("/"));
}

function cacheHashedFiles(_path: string, c: Context): void {
  if (c.req.path.startsWith(HASHED_FILES)) {
    c.header("Cache-Control", "public, max-age=31536000, immutable");
  }
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function toPuzzleDto(r: PuzzleRecord) {
  return {
    id: r.id,
    puzzle: serializePuzzle(r.puzzle),
    origin: r.origin,
    level: r.level,
    createdAt: iso(r.createdAt),
  };
}

function toPuzzleSummary({ record: r, creatorName, daily, progress }: LibraryEntry) {
  return {
    id: r.id,
    width: r.puzzle.grid.width,
    height: r.puzzle.grid.height,
    clues: serializePuzzle(r.puzzle).clues,
    origin: r.origin,
    source: puzzleSource(r),
    level: r.level,
    createdAt: iso(r.createdAt),
    creatorName,
    daily,
    progress,
  };
}

function toHintDto(hint: Hint) {
  switch (hint.kind) {
    case "solved":
      return { kind: "solved" as const };
    case "mistake":
      return { kind: "mistake" as const, edge: hint.edge, count: hint.count };
    case "reveal":
      return { kind: "reveal" as const, edge: hint.edge };
    case "step":
      return { kind: "step" as const, ...toStepDto(hint.step), before: hint.before.map(toStepDto) };
  }
}

function toStepDto(step: Step) {
  const dto = { ...toDeductionDto(step), ...toSidesDto(step.sides) };
  const { probe } = step;
  if (probe === undefined) return dto;
  const x = probe.contradiction;
  return {
    ...dto,
    probe: {
      assumed: toChangeDto(probe.assumed),
      steps: probe.steps.map(toDeductionDto),
      contradiction: {
        kind: x.kind,
        edge: x.edge,
        cells: [...x.cells],
        dots: [...x.dots],
        edges: [...x.edges],
      },
    },
  };
}

function toDeductionDto(step: Deduction) {
  return {
    rule: step.rule,
    changes: step.changes.map(toChangeDto),
    cells: [...step.cells],
    dots: [...step.dots],
  };
}

function toSidesDto(sides: SideProof | undefined) {
  if (sides === undefined) return {};
  const node = (v: number) => (v === NONE ? null : v);
  const fact = (f: SideFact) => ({
    a: node(f.a),
    b: node(f.b),
    same: f.same,
    clue: node(f.clue),
  });
  return {
    sides: {
      cells: sides.cells.map(({ cell, group, flip }) => ({ cell, group, flip })),
      edges: [...sides.edges],
      known: sides.known.map(fact),
      forced: sides.forced.map(fact),
    },
  };
}

function toChangeDto(ch: EdgeChange) {
  return {
    edge: ch.edge,
    state: ch.state === EdgeState.Line ? ("line" as const) : ("cross" as const),
  };
}

function toJobDto(job: Job) {
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    progress: job.progress,
    result: job.result?.kind === "generate" ? { puzzleId: job.result.puzzleId } : null,
    error: job.error,
    createdAt: iso(job.createdAt),
    startedAt: job.startedAt === null ? null : iso(job.startedAt),
    finishedAt: job.finishedAt === null ? null : iso(job.finishedAt),
  };
}
