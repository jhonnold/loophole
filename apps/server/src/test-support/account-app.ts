import { expect } from "bun:test";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import { openDatabase } from "../adapters/db/database.ts";
import { SqliteJobQueue } from "../adapters/db/job-queue.ts";
import { SqlitePuzzleRepository } from "../adapters/db/puzzle-repository.ts";
import { createApp } from "../api/app.ts";
import { JobManager } from "../managers/job-manager.ts";
import { PuzzleManager } from "../managers/puzzle-manager.ts";
import { accountDeps } from "./accounts.ts";
import { dailyDeps } from "./daily.ts";
import { FakeClock, sequentialIds } from "./fakes.ts";
import { healthManager } from "./health.ts";
import { sender, sessionCookie } from "./http.ts";
import { sqliteProgress } from "./progress.ts";
import { submissionDeps } from "./submissions.ts";

/** The API with helpers for the account route tests; it starts at 2026-10-25 12:00 UTC. */
export function setupAccounts(options: { trustProxy?: boolean } = {}) {
  const db = openDatabase(":memory:");
  const clock = new FakeClock(Date.UTC(2026, 9, 25, 12));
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
  const app = createApp({
    puzzles,
    ...dailyDeps(db, clock, puzzles),
    progress: sqliteProgress(db, puzzles, clock),
    health: healthManager(db, clock),
    jobs,
    ...submissionDeps(db, clock, puzzles, jobs),
    ...deps,
    trustProxy: options.trustProxy ?? false,
  });

  const send = sender(app);

  const signUp = (username = "ann", options: { address?: string } = {}) =>
    send(
      "POST",
      "/api/auth/signup",
      { username, password: "hunter22" },
      { address: options.address },
    );

  /** Logs in and returns the session cookie. */
  const logIn = async (username = "ann", password = "hunter22", cookie?: string) => {
    const res = await send("POST", "/api/auth/login", { username, password }, { cookie });
    expect(res.status).toBe(200);
    return sessionCookie(res);
  };

  return { app, clock, users: deps.users, addAccount: deps.addAccount, send, signUp, logIn };
}
