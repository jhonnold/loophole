# WT26b `puzzle-library-api` — implementation plan

Branch `feat/puzzle-library-api`, worktree `/home/jhonnold/projects/loophole-wt/puzzle-library-api`, on `main` (`1652059`). Second of three PRs that bring the app up to the design kit's "Home v2 & Puzzles" row: 26a refreshes the kit, this one is the server side, and 26c (`feat/home-v2`) builds Home v2, In progress and Puzzles on it. PRD: FR-21 (saved progress), FR-22 (dailies), FR-27 (player-made puzzles), FR-29 (levels). DECISIONS: the three WT26b entries.

## Goal

1. **Core**: the built-in puzzles move from the web app to `BUILTIN_PUZZLES` (`builtins.ts`, `large-builtins.ts`) as plain data: id, name, wire, no solutions. `apps/web/scripts/large-fixtures.ts` writes the large ones there; their solutions stay in the web app's test support. The web app's `FIXTURES` maps them, adding the subtitle, so it behaves as before. The test that the ids are unique and each puzzle has one solution moves to core.
2. **Migration 011**: `puzzles.builtin` (0 or 1, default 0) by `ALTER TABLE`, not a table rebuild, and the `puzzles_by_library` index on `(status, release_at, created_at DESC, id)`: the library's order, so a page needs no sort.
3. **Seed**: `PuzzleManager.seedBuiltins` stores each built-in puzzle that is missing, under its own id, with `builtin` = 1, origin `generated`, published, its `puzzleLevel`, a fixed creation time (`BUILTINS_CREATED_AT`, one ms less for each later one), and its solution (from `verify`) in the blob store. `api/main.ts` runs it before serving; a failure is logged per puzzle and retried on the next start. The worker does not seed.
4. **`GET /api/puzzles`**: the puzzle library.
   - Query: `size` (`5-7`, `8-15`, `16-30`, `31-100`, by the larger side; the smallest takes boards under 5), `level`, `source` (`builtin`, `generated`, `submitted`), `status` (`not-started`, `in-progress`, `solved`; 401 for a guest), `offset` (default 0), `limit` (1–100, default 20).
   - Response `{ items, total }`. `PuzzleSummary` gains `source`, `creatorName` (the creator's display name, or null) and `progress` (`{ solved, elapsedMs }` for the logged-in player, or null).
   - Repository: `listPublished` → `listLibrary(query)`, one static statement with every filter bound (null when off), and a count with the same `WHERE`. Daily puzzles stay out.
5. **`GET /api/users/{userId}/progress`**: takes `offset`; `ProgressSummary` gains `source`, `level` and `daily` (`{ day, size }` or null); the response adds `total`. The repository joins `puzzles` and `dailies`, and the visibility check (published, released) moves from the manager into SQL so `total` matches the items.
6. **Web**: `lib/puzzles/api.ts` reads the new shapes and leaves built-in puzzles out of the list, since the app lists its own copies first. No new UI (26c).
7. **Docs**: DECISIONS, the README status, the server and web AGENTS files. The PRD's library FR comes with 26c, which adds the screens.

Out of scope:
- syncing built-in progress to the server (26c drops the local-only rule)
- the Home v2, In progress and Puzzles screens
- levels for built-in puzzles: they have no `meta.level`, so all are hard, where the design shows a 5×5 and a 7×7 as easy

## Validated (this machine, Bun 1.3.13)

- `bun run check`: green, 998 pass, 3 skip.
- `E2E_PORT=4411 bun run test:e2e`: 184 passed.
- `bun apps/web/scripts/large-fixtures.ts` then `bun run format` rewrites `large-builtins.ts` byte for byte.
- Seed time with an in-memory blob store: 36–42 ms for all seven on a new database, 1.3 ms when they are stored.
- `EXPLAIN QUERY PLAN` for the library page and count, with no filter and with every filter: both search `puzzles_by_library` on `(status, release_at)` and the page has no temp B-tree. With the planned `(status, release_at, builtin, origin, level, created_at)` the page used the old `puzzles_by_status_created` and sorted for the id tiebreak.
- `?size=31+` reaches the API as `31 ` (Hono decodes `+` as a space), hence `31-100`.
- The API started with no blob store reachable logs one error per built-in puzzle, then serves (`/api/puzzles` → `{ items: [], total: 0 }`, `?status=solved` → 401).
