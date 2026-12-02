# WT26c `home-v2` — implementation plan

Branch `feat/home-v2`, worktree `/home/jhonnold/projects/loophole-wt/home-v2`, stacked on `feat/puzzle-library-api` (26b) with `feat/design-refresh` (26a) merged in. Third of three PRs that bring the app up to the design kit's "Home v2 & Puzzles" row: 26a refreshed the kit, 26b built the server side, and this one builds the screens on it. PRD: FR-32 (new: the puzzle library), FR-22 (Home, updated), FR-21 (saved progress), FR-29 (levels). DECISIONS: the five WT26c entries.

## Goal

1. **Core**: each built-in puzzle carries its level in `meta.level`: the easiest level whose rules (lookahead within its budget) solve it, else hard, left out at hard. `apps/web/scripts/large-fixtures.ts` grades the large ones as it writes them; `builtins.test.ts` grades every built-in and compares.
2. **Server**: `seedBuiltins` sets each built-in's level before it skips the stored ones (`PuzzleRepository.setBuiltinLevel`: `UPDATE … WHERE id = $id AND builtin = 1 AND level <> $level`), so databases seeded as all hard are put right.
3. **Web, data**:
   - The sync module drops the local-only rule for built-in puzzles (`isBuiltIn`); guest built-in saves join the "Add to my account" offer.
   - `ProgressSync.list(offset, limit)` returns `{ items, total }`; `dropProgress` is Start over from a list.
   - `PuzzleSource` loses `list()`: `withServer` keeps `get` and `hint` local-first.
   - `lib/puzzles/library.ts`: the four filters, their URL form, pages of `GET /api/puzzles` (status only when logged in).
   - `lib/puzzles/label.ts`: "Practice · Hard 10×10", "Daily · 28 Nov · Small 7×7", "Player-made · 12×12"; library source and status lines.
   - `lib/daily/view.ts`: `nextDaily` (Resume or Start) and `dailyNote` ("All hard · same for everyone").
   - `lib/nav.ts`: Puzzles (`/puzzles`); `/in-progress` under Today.
4. **Web, UI**:
   - Home v2: streak line (phones) or card (≥900px), daily covers without kana or level, Resume/Start button, Continue (three rows, ×, "All in progress (N)"), the New puzzle card with segmented size and level, Browse puzzles, Techniques; a guest's account and "New to Slitherlink?" cards. Two columns from 900px via `MediaQuery`.
   - `/in-progress`: every unsolved puzzle, newest first, ×, Load more.
   - `/puzzles`: four selects synced to the URL (no Status for guests), "N puzzles · newest first · Showing 1–k", cards, Load more; filters beside the results from 900px.
   - Header: Today · Puzzles · Create · Ranks; on phones the logo alone, tighter items and a round account icon, the theme switch on a second row.
5. **Tests**: unit tests for `label.ts`, `library.ts`, `nav.ts`, `nextDaily`, `dailyNote`, `coverTint`, the sync list and built-in saves; `home.e2e.ts`, `puzzles.e2e.ts` (with `tests/library-mocks.ts`), header sections in `nav.e2e.ts`, a11y screens for `/puzzles` (guest and player) and `/in-progress`; the home, techniques, generate and hint tests follow the new Home.
6. **Docs**: PRD, DECISIONS, the README, the web and server AGENTS files, the design kit README and gallery.

Out of scope:
- the desktop artboard's filter chips (selects at every width)
- moving `GuestImport` or the theme switch
- refilling Continue to three after × (it shows two until the next visit)

## Validated (this machine, Bun 1.3.13)

- `bun run check`: green, 1015 pass, 3 skip.
- `E2E_PORT=4421 bun run test:e2e`: 220 passed.
- `bun apps/web/scripts/large-fixtures.ts` then `bun run format` rewrites `large-builtins.ts` byte for byte; the test solutions are unchanged.
- Graded levels: `tiny-5`, `small-7`, `medium-10` hard (`small-7` and `medium-10` stuck at every level); `large-20`, `big-30`, `huge-40`, `giant-100` easy.
- Header height: 110px (two rows) at 360 and 390, guest and logged in; 58px at 1440.
- `bun run test:perf` with no server (load average 0.6): 4 passed; home first interaction p95 1918 ms (the base commit, one run measured the same way: 2011 ms, over the 2 s budget; one run each), play 1578 ms; built-in boards' frame times p95 16.8 ms.
- Screenshots at 360×640, 390×664 and 1440×900, light and dark, of Home (guest and logged in), In progress and Puzzles, checked by eye against HomeV2, HomeV2Guest, HomeV2Desktop, InProgress, Puzzles and PuzzlesDesktop.
