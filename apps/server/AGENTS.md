# server

The Loophole backend: one package with two entrypoints that share a SQLite database and an S3-compatible blob store (Garage in development). The HTTP API (Hono with `@hono/zod-openapi`) serves puzzles, queues background jobs and, in production, the built web app. The worker polls the jobs table and runs generation and verification in Bun worker threads under a hard time limit.

The code is layered, and Biome's import rules check the direction:

- Entrypoints (HTTP routes, the worker loop) translate between wire shapes and domain types and validate input with zod. They call managers and hold no business logic.
- Managers hold the business logic. They depend on the core package and on the adapter interfaces in the ports module, not on concrete adapters, so their tests run on the fakes in test support.
- Adapters implement those interfaces (SQLite repositories and job queue, blob stores, the thread task runner, the clock, password hashing, the rate limiter, the photo reader) and convert rows and objects to domain types.
- Each process has a composition root that reads the settings and wires adapters into managers; the OpenAPI document has its own.

Conventions:

- SQL runs as prepared statements with named parameters. A schema change is a new numbered migration file; files that have run stay as they are. Foreign keys are off while migrations run, so a table can be rebuilt without deleting the rows that refer to it, and each file is checked for orphans before it commits.
- Solutions and solver traces live in the blob store, and puzzle responses carry clues only (PRD FR-25). Server code that needs a solution reads it through the puzzle manager; hints are worked out here from the stored solution (the hint manager), so a client never needs it.
- After changing a route or a request or response schema, run `bun run gen:api` to regenerate `openapi.yaml` and the client package. The gate fails while they are stale.
- Server commands run from the repo root, so Bun loads the root `.env` and relative paths in the settings resolve from there.
- Routes that need a logged-in user call `currentUser(c, sessions)` from the session cookie module and answer 401 when it is null. A sign-up that waits for an admin is a `users` row with no `approved_at`; it never gets a session, so nothing else checks for approval. One middleware (`adminsOnly`) refuses everyone but admins under `/api/admin/`, so an admin route goes there and doesn't check again. Every state-changing request under `/api` goes through the CSRF check, so list a 403 response on new POST, PUT and DELETE routes. A route without a request body isn't covered by the JSON-only rule, so it relies on that check and SameSite alone.
- Routes for one player's own data name the user in the path (`/api/users/{userId}/…`) and answer 403 when it isn't the logged-in user (`pathUser`), so a page that still shows an earlier login can't read or write another account's data.
- A table that holds a user's data references `users(id) ON DELETE CASCADE`, so deleting the account deletes it (PRD NFR-6). Published puzzles are the exception: their `creator_id` is set to null instead.
- An unpublished puzzle is 404 to players wherever it would show up (a route, a list, a hint); only admins can open it.
- `PuzzleManager.get` hides a daily puzzle before its release time, so reach puzzles players may see through it. Ranked attempts and leaderboards read the `attempts` table, not saved progress.
- `GET /api/daily/week` leaves out the clues of today's dailies until the player has an attempt, since the clock starts with them. It keeps the page from showing them early and is no secret: `GET /api/puzzles/{id}` serves them to anyone from 00:00 UTC.
- Core's built-in puzzles (`BUILTIN_PUZZLES`) are rows too, with `builtin` = 1 and origin `generated`: the API stores any that are missing when it starts (`PuzzleManager.seedBuiltins`), under the web app's ids. A puzzle's source is built-in (`builtin` = 1), generated (origin `generated`, `builtin` = 0) or player-made (origin `submitted`); the API sends it as `source` (domain `puzzleSource`).
- A stored puzzle's level is its `level` column: the generator's result decides it for generated puzzles, submitted ones take the level the worker grades them at once they verify (core's `gradeLevel`; those from before grading are hard), and built-in ones take the level core grades them at (`meta.level` in `BUILTIN_PUZZLES`), which `seedBuiltins` also puts right on rows stored before. The puzzle repository puts it back in `meta.level` when it loads a row, so hints use it; never take a level from a puzzle a client sent.
- Workers claim jobs by `priority` (`JOB_PRIORITY` in the domain module: verifications, then daily puzzles, then players' generations), and the worker runs verifications in a lane of their own. On SIGTERM it drains for `WORKER_DRAIN_MS`, then gives the running job back to the queue.
- In a schema, write "this registered schema or null" as `z.union([Schema, z.null()])`. `.nullable()` on a schema registered with `.openapi("Name")` makes the shared component itself nullable.
- Reading a photo (`PhotoImportManager`) takes five paid calls to OpenRouter: check every limit before them and before the photo's bytes are read, never repeat them, and never log or store the photo or the answers. The model says where in the photo the digits are; `placeDigits` works out the cells. The API holds the request open while the model works, which is why its idle timeout is long.
- Every route under `/api` counts towards a limit per client address (`addressLimits` in `client-address.ts`). A route that costs much more than a query gets one of its own in `app.ts`, on `trafficLimiter`; `limiter` is for logins and accounts.
- Count for monitoring through the `ApiMetrics` and `WorkerMetrics` ports (optional deps, so tests can leave them out). Label metrics by route template or a small fixed set of values, not by ids or raw paths.
- Log with `console.*`: the composition roots turn every call into a JSON line with the request id and mask emails, tokens and secrets. Still keep emails, tokens and message bodies out of log calls.
- Tests: managers with fakes, repositories on in-memory SQLite, routes through `app.request`, the task runner with real threads. The Garage test skips itself when Garage isn't running. `docs/TESTING.md` has the details.
